"""Single owner of report mutations. ReportSection rows are the source of truth;
Message.citations["report_artifact"] is only a cache rebuilt from them."""
from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone

from typing import Callable, Iterable, TypeVar

from fastapi import HTTPException
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.db.models import Report, ReportConversationMessage, ReportSection
from app.services.report_document import strip_matching_heading

SKIP_IDS = {"report_head", "report_foot"}
MAX_TURNS = 50


def _now():
    return datetime.now(timezone.utc)


def safe_strip(content: str | None, title: str | None) -> str:
    """strip_matching_heading, but a no-op when the heading was cleared (empty title)."""
    if not (title or "").strip():
        return content or ""
    return strip_matching_heading(content or "", title)


def get_report(db: Session, chat_id, user_id) -> Report | None:
    return db.scalar(select(Report).where(Report.chat_id == chat_id, Report.user_id == user_id)
                     .order_by(Report.updated_at.desc()))


def rows(db: Session, report: Report) -> list[ReportSection]:
    out = list(db.scalars(select(ReportSection).where(ReportSection.report_id == report.id)
                          .order_by(ReportSection.position.asc())))
    legacy = [r for r in out if r.kind is None]
    for r in legacy: 
        r.kind = classify(r.section_key, r.title)
    if legacy:
        db.flush()
    return out


def section_dict(r: ReportSection) -> dict:
    return {"section_id": r.section_key, "kind": r.kind or "body", "title": r.title,
            "title_html": r.title_html, "content": r.content or "", "html": r.content_html,
            "confidence": "medium"}


def section_dicts(db: Session, report: Report) -> list[dict]:
    return [section_dict(r) for r in rows(db, report)]


def build_artifact(db: Session, msg, report: Report, base: dict | None = None) -> dict:
    art = dict(base if base is not None else ((msg.citations or {}).get("report_artifact") or {}))
    art.update(title=report.title, title_html=report.title_html, references=report.references or [],
               sections=section_dicts(db, report), kinds=caps(), version=report.version)
    return art


def check_version(report: Report, base: int | None) -> None:
    if base is not None and base != report.version:
        raise HTTPException(409, "This report changed in another tab or request. Reloading the latest version.")


def _finish(db: Session, report: Report) -> None:
    """Every mutation ends here: one place that enforces ordering invariants and bumps the version."""
    db.flush()
    ordered = stable_trailing(rows(db, report), lambda r: r.kind)
    for i, r in enumerate(ordered):
        r.position = i
    report.plan = [{"id": r.section_key, "title": r.title,
                    "status": "done" if (r.content or "").strip() else "pending"} for r in ordered]
    report.version = (report.version or 1) + 1
    report.updated_at = _now()
    db.flush()


def mirror(db: Session, report: Report, sections: list[dict]) -> None:
    """Make DB equal to `sections` (insert, update, delete, reorder). Used after generation and migration."""
    stored = {r.section_key: r for r in rows(db, report)}
    seen: set[str] = set()
    pos = 0
    for s in sections:
        key = str(s.get("section_id") or s.get("id") or f"s_{uuid.uuid4().hex[:8]}")
        if key in seen or key in SKIP_IDS:
            continue
        seen.add(key)
        r = stored.get(key)
        if r is None:
            r = ReportSection(report_id=report.id, section_key=key, title="", content="", position=pos)
            db.add(r)
        t = s.get("title")
        if t is None:
            t = r.title or "Untitled section"
        r.title = t[:200]
        r.kind = r.kind or s.get("kind") or classify(key, r.title)
        r.content = safe_strip(s.get("content") or "", r.title)
        r.content_html = s.get("html") or None
        r.title_html = s.get("title_html") or None
        r.position = pos
        r.status = "done" if r.content.strip() else "pending"
        pos += 1
    for key, r in stored.items():
        if key not in seen:
            db.delete(r)
    _finish(db, report)


def apply_patch(db: Session, report: Report, patches, sanitize, *, title=None, title_html=None) -> None:
    by_key = {r.section_key: r for r in rows(db, report)}
    for p in patches:
        r = by_key.get(p.section_id)
        if r is None:
            raise HTTPException(404, "Section not found. Reload the report.")
        if p.content is not None:
            r.content = p.content
            r.content_html = sanitize(p.html) or None
            r.status = "done" if p.content.strip() else "pending"
        if p.title is not None:
            r.title = p.title.strip()[:200]
        if p.title_html is not None:
            r.title_html = sanitize(p.title_html) or None
    if title is not None:
        report.title = title.strip()[:200]
    if title_html is not None:
        report.title_html = sanitize(title_html) or None
    _finish(db, report)


def apply_refine(db: Session, report: Report, *, contents: dict[str, str], added: list[dict],
                 removed: set[str], order: list[str], cleared: set[str]) -> None:
    """Merge a refine result onto the CURRENT DB state (never overwrites concurrent manual edits)."""
    by = {r.section_key: r for r in rows(db, report)}
    for k in cleared:
        r = by.get(k)
        if r and get_kind(r.kind).clearable:
            r.content, r.content_html, r.status = "", None, "pending"
    for k in removed:
        if k in by:
            db.delete(by.pop(k))
    for a in added:
        k = a["section_id"]
        if k not in by:
            title = (a.get("title") or "")[:200]
            r = ReportSection(report_id=report.id, section_key=k, title=title,
                              kind=a.get("kind") or classify(k, title),
                              content="", status="pending", position=len(by))
            db.add(r)
            by[k] = r
    for k, md in contents.items():
        r = by.get(k)
        if r:
            r.content = safe_strip(md, r.title)
            r.content_html, r.status = None, "done"
    ordered = [k for k in order if k in by] + [k for k in by if k not in order]
    for i, k in enumerate(ordered):
        by[k].position = i
    _finish(db, report)


def append_turn(db: Session, report: Report, role: str, content: str) -> None:
    db.add(ReportConversationMessage(report_id=report.id, role=role, content=content))
    db.flush()
    old = list(db.scalars(select(ReportConversationMessage.id).where(
        ReportConversationMessage.report_id == report.id)
        .order_by(ReportConversationMessage.created_at.desc()).offset(MAX_TURNS)))
    if old:
        db.execute(delete(ReportConversationMessage).where(ReportConversationMessage.id.in_(old)))


def ensure_report(db: Session, msg, user_id) -> Report:
    """Legacy reports (artifact only) get a durable row on first edit."""
    report = get_report(db, msg.chat_id, user_id)
    if report:
        return report
    art = (msg.citations or {}).get("report_artifact") or {}
    if not art:
        raise HTTPException(404, "Report not found.")
    report = Report(session_id=msg.chat.session_id, chat_id=msg.chat_id, user_id=user_id,
                    title=(art.get("title") or "Report")[:200], title_html=art.get("title_html"),
                    status="completed", references=art.get("references") or [], plan=[])
    db.add(report)
    db.flush()
    mirror(db, report, art.get("sections") or [])
    return report


T = TypeVar("T")


@dataclass(frozen=True)
class SectionKind:
    name: str
    default_title: str = ""
    aliases: tuple[str, ...] = ()
    derived: bool = False      
    ai_rewritable: bool = True
    clearable: bool = True
    removable: bool = True
    singleton: bool = False      
    trailing: bool = False       
    exports: bool = True


KINDS: dict[str, SectionKind] = {k.name: k for k in (
    SectionKind("body"),
    SectionKind("references", "References",
                aliases=("references", "reference", "bibliography", "works cited"),
                derived=True, ai_rewritable=False, clearable=False, singleton=True, trailing=True),
)}
DEFAULT = KINDS["body"]
_ALIASES = {a: k.name for k in KINDS.values() for a in k.aliases}
_PUBLIC = ("default_title", "derived", "ai_rewritable", "clearable", "removable",
           "singleton", "trailing", "exports")


def get_kind(name: str | None) -> SectionKind:
    return KINDS.get(name or "body", DEFAULT)


def kind_names() -> list[str]:
    return list(KINDS)


def classify(section_id: str | None, title: str | None) -> str:
    for v in (section_id, title):
        name = _ALIASES.get((v or "").strip().lower())
        if name:
            return name
    return "body"


def caps() -> dict[str, dict]:
    """Shipped to the client so it never duplicates this registry."""
    return {k.name: {f: getattr(k, f) for f in _PUBLIC} for k in KINDS.values()}


def stable_trailing(items: Iterable[T], kind_of: Callable[[T], str | None]) -> list[T]:
    items = list(items)
    head = [i for i in items if not get_kind(kind_of(i)).trailing]
    return head + [i for i in items if get_kind(kind_of(i)).trailing]


MAX_OPS = 8
MAX_ADDS = 4
PLANNER_SYSTEM = "You turn edit instructions into operations on report sections. Return only JSON."


def plan_schema() -> str:
    return (
        'Return JSON only: {"ops":[...]}. Each op is one of:\n'
        '{"op":"rewrite","section_ids":[...]}  rewrite the text of existing sections\n'
        '{"op":"rewrite_all"}\n'
        '{"op":"clear","section_ids":[...] or "all"}  empty the text, keep the sections\n'
        '{"op":"remove","section_ids":[...]}  delete sections entirely\n'
        '{"op":"add","title":"","kind":"<kind>","after":"<section_id or null>","brief":""}\n'
        '{"op":"reorder","order":[section ids in the new order]}\n'
        f"kind is one of: {', '.join(kind_names())}. Use only ids listed in SECTIONS. "
        'Combine ops when the instruction asks for several things; return {"ops":[]} if none apply.')


def inventory(sections: list[dict]) -> str:
    lines = []
    for s in sections:
        k = get_kind(s.get("kind"))
        tags = [f"kind={k.name}"]
        if k.derived:
            tags.append("generated automatically")
        if not k.ai_rewritable:
            tags.append("text not rewritable")
        lines.append(f"- [{s['section_id']}] {s.get('title') or '(untitled)'} ({'; '.join(tags)})")
    return "\n".join(lines)


def outline(sections: list[dict]) -> str:
    return "\n".join(f"- [{s['section_id']}] {s.get('title') or '(untitled)'}" for s in sections)


def parse_ops(raw) -> list[dict]:
    ops = raw.get("ops") if isinstance(raw, dict) else None
    if not isinstance(ops, list):
        return []
    return [o for o in ops if isinstance(o, dict) and isinstance(o.get("op"), str)]


@dataclass
class EditResult:
    sections: list[dict]
    rewrite: list[str] = field(default_factory=list)
    briefs: dict[str, str] = field(default_factory=dict)
    added: dict[str, str] = field(default_factory=dict) 
    cleared: dict[str, str] = field(default_factory=dict)
    removed: list[str] = field(default_factory=list)   
    reordered: bool = False
    rejected: list[dict] = field(default_factory=list)      

    @property
    def mutated(self) -> bool:
        return bool(self.added or self.cleared or self.removed or self.reordered)

    def sentences(self) -> list[str]:
        out = []
        if self.removed:
            out.append("Removed " + ", ".join(self.removed) + ".")
        if self.added:
            out.append("Added " + ", ".join(self.added.values()) + ".")
        if self.cleared:
            out.append("Cleared the text of " + ", ".join(self.cleared.values()) + ".")
        if self.reordered:
            out.append("Reordered sections.")
        return out


def _label(s: dict) -> str:
    return s.get("title") or "Untitled"


def _select(o: dict, by: dict[str, dict]) -> list[str]:
    spec = o.get("section_ids")
    if spec == "all" or o.get("op") == "rewrite_all":
        return list(by)
    if isinstance(spec, list):
        return [i for i in dict.fromkeys(str(x) for x in spec) if i in by]
    return []


def _add(o: dict, res: EditResult) -> bool:
    title = str(o.get("title") or "").strip()[:120]
    declared = str(o.get("kind") or "body")
    name = declared if declared in kind_names() and declared != "body" else classify(None, title)
    k = get_kind(name)
    title = title or k.default_title
    if not title:
        return False
    secs = res.sections
    if k.singleton and any(get_kind(s.get("kind")).name == k.name for s in secs):
        res.rejected.append({"title": title, "reason": "already exists"})
        return False
    ids = [s["section_id"] for s in secs]
    after = str(o.get("after") or "")
    if k.trailing:
        pos = len(secs)
    elif after in ids:
        pos = ids.index(after) + 1
    else:
        pos = next((i for i, s in enumerate(secs) if get_kind(s.get("kind")).trailing), len(secs))
    sid = f"s_{uuid.uuid4().hex[:8]}"
    secs.insert(pos, {"section_id": sid, "title": title, "kind": k.name, "content": "", "confidence": "medium"})
    res.added[sid] = title
    if not k.derived:
        res.rewrite.append(sid)
        res.briefs[sid] = str(o.get("brief") or "")[:500]
    return True


def execute(ops: list[dict], sections: list[dict]) -> EditResult:
    res = EditResult([dict(s) for s in sections])
    secs = res.sections
    original = [s["section_id"] for s in secs]
    adds, saw_reorder = 0, False
    for o in ops[:MAX_OPS]:
        name = o.get("op")
        by = {s["section_id"]: s for s in secs}
        if name in ("rewrite", "rewrite_all"):
            for i in _select(o, by):
                if get_kind(by[i].get("kind")).ai_rewritable:
                    if i not in res.rewrite:
                        res.rewrite.append(i)
                elif name == "rewrite":
                    res.rejected.append({"title": _label(by[i]), "reason": "generated automatically"})
        elif name == "clear":
            for i in _select(o, by):
                s = by[i]
                if get_kind(s.get("kind")).clearable and ((s.get("content") or "").strip() or s.get("html")):
                    s["content"] = ""
                    s.pop("html", None)
                    res.cleared[i] = _label(s)
        elif name == "remove":
            for i in _select(o, by):
                s = by[i]
                if not get_kind(s.get("kind")).removable:
                    res.rejected.append({"title": _label(s), "reason": "cannot be removed"})
                    continue
                secs[:] = [x for x in secs if x["section_id"] != i]
                res.removed.append(_label(s))
                for d in (res.cleared, res.added, res.briefs):
                    d.pop(i, None)
                if i in res.rewrite:
                    res.rewrite.remove(i)
        elif name == "add" and adds < MAX_ADDS:
            adds += _add(o, res)
        elif name == "reorder":
            saw_reorder = True
            rank = {str(x): n for n, x in enumerate(o.get("order") or [])}
            secs.sort(key=lambda s: rank.get(s["section_id"], len(rank)))
    secs[:] = stable_trailing(secs, lambda s: s.get("kind"))
    if saw_reorder:
        final = [s["section_id"] for s in secs]
        res.reordered = [i for i in final if i in original] != [i for i in original if i in final]
    return res
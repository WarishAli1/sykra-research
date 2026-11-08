import asyncio
import json
import time
import uuid
import io
import traceback
import re
from datetime import datetime, timezone
from typing import Literal, Optional
from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile, File
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session as DBSession
from slowapi import Limiter
from slowapi.util import get_remote_address
from app.agents.graph import research_graph
from app.agents.nodes.report_source_node import build_source_text, extract_records, ExtractionError
from app.agents.nodes.report_structure_node import (
    RequestAnalysis, StructureSection, ReportStructureDraft, build_structure_draft,
    structure_to_plan, structure_to_contracts, build_brief, detect_report_type,
)
from app.agents.nodes.retrieve_uploaded_node import load_uploaded_full_text
from app.agents.report_modules import get_disclaimer
from app.api.routes.chat import (
    _get_or_create_chat, _persist_message, _create_message, _update_message,
    _build_initial_state, _build_paper_results, _safe_reference_entries,
)
from app.auth import get_current_user
from app.config import settings
from app.db.database import get_db
from app.db.models import Chat, LibraryPaper, Message, ResearchSession, User, Report, ReportSection, ReportConversationMessage
from app.services.vector_store import vector_store
from app.services.graph_store import graph_store
from app.pdf.pdf_renderer import sanitize_report_html
from app.models.schemas import ChatRequest, ConfirmedRecord, ReportPrepareRequest, ReferenceEntry
from app.services import cancellation
from app.services.citation_grounding import ground_text
from app.services.filename_service import generate_filename
from app.services.library_store import save_papers
from app.services.llm_client import get_llm
from app.services.previous_papers import previous_papers_from_db
from app.services.reference_builder import CitationNumberer, paper_id_to_ref_id_map
from app.services.report_document import dedupe_sections, extract_guide_titles, guide_diff, strip_matching_heading
from app.services import background_jobs
from app.services import report_service as rs
from app.services.report_service import (
    PLANNER_SYSTEM, execute, inventory, outline, parse_ops, plan_schema,
    caps as kind_caps, classify, get_kind,
)
from app.services.sse import (
    sse_event, progress_event, bridge_register, bridge_push, bridge_get,
    bridge_cleanup, stream_section_words,
)
from app.utils.text_sanitizer import sanitize_for_web_preserving_math
from langchain_core.messages import SystemMessage, HumanMessage

router = APIRouter(tags=["report"])
limiter = Limiter(key_func=get_remote_address)
log_print = print


class ReportStructureRequest(BaseModel):
    query: str = Field(min_length=3, max_length=12000)
    session_id: Optional[str] = None
    evidence_mode: Literal["literature", "uploaded", "blended"] = "literature"
    guideline_text: Optional[str] = None


class StructureSectionInput(BaseModel):
    section_id: str
    title: str
    level: int = 1
    purpose: str = ""
    reason: str = ""
    structure_source: str = "llm_default"
    evidence_required: bool = False
    target_words: int = 250
    data_scope: str = "all"


class ReportRunRequest(BaseModel):
    query: str = Field(min_length=3, max_length=12000)
    session_id: str
    chat_id: Optional[str] = None
    request_id: str
    evidence_mode: Literal["literature", "uploaded", "blended"] = "literature"
    report_type: Optional[str] = None
    execution_path: Optional[str] = None
    title: Optional[str] = None
    guideline_text: Optional[str] = None
    analysis: Optional[dict] = None
    sections: list[StructureSectionInput] = Field(min_length=1, max_length=12)
    confirmed_source_records: Optional[list[ConfirmedRecord]] = None


class ReportRefineRequest(BaseModel):
    chat_id: str
    message_id: str
    instruction: str = Field(min_length=2, max_length=4000)
    request_id: str
    guideline_text: Optional[str] = Field(None, max_length=20000)
    data_text: Optional[str] = Field(None, max_length=200_000)
    has_upload: bool = False

class SectionPatch(BaseModel):
    section_id: str
    content: str | None = None
    title: str | None = Field(None, max_length=200)
    html: str | None = Field(None, max_length=500_000)
    title_html: str | None = Field(None, max_length=20_000)


class ReportPatchRequest(BaseModel):
    chat_id: str
    message_id: str
    base_version: int | None = None
    sections: list[SectionPatch] = Field(default_factory=list)
    title: str | None = Field(None, max_length=200)
    title_html: str | None = Field(None, max_length=20_000)


def _set_or_pop(d: dict, key: str, raw_html: str | None) -> None:
    """Store sanitized html under key; empty value removes it (= back to default look)."""
    clean = sanitize_report_html(raw_html)
    if clean:
        d[key] = clean
    else:
        d.pop(key, None)


def _own_message(db: DBSession, user: User, chat_id: str, message_id: str) -> Message:
    try:
        cid, mid = uuid.UUID(chat_id), uuid.UUID(message_id)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Invalid identifier.") from exc
    msg = db.get(Message, mid)
    if not msg or msg.chat_id != cid or msg.chat.user_id != user.id:
        raise HTTPException(status_code=404, detail="Report not found.")
    return msg


@router.post("/report/structure", response_model=ReportStructureDraft)
@limiter.limit("20/minute")
async def report_structure(request: Request, req: ReportStructureRequest,
                           user: User = Depends(get_current_user),
                           db: DBSession = Depends(get_db)):
    if req.session_id:
        try:
            sid = uuid.UUID(req.session_id)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail="Invalid session identifier.") from exc
        owned = db.scalar(select(ResearchSession).where(
            ResearchSession.id == sid, ResearchSession.user_id == user.id))
        if not owned:
            raise HTTPException(status_code=404, detail="Session not found.")
    draft = await build_structure_draft(req.query, req.guideline_text or "")
    return draft


@router.post("/report/prepare")
@limiter.limit("10/minute")
async def report_prepare(request: Request, req: ReportPrepareRequest,
                         user: User = Depends(get_current_user),
                         db: DBSession = Depends(get_db)):
    texts: list[str] = []
    if req.evidence_mode in ("uploaded", "blended") and req.session_id:
        try:
            session_uuid = uuid.UUID(req.session_id)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail="Invalid session identifier.") from exc
        owned = db.scalar(select(ResearchSession).where(
            ResearchSession.id == session_uuid, ResearchSession.user_id == user.id))
        if not owned:
            raise HTTPException(status_code=404, detail="Session not found.")
        texts = await asyncio.to_thread(
            load_uploaded_full_text, req.session_id, settings.REPORT_EXTRACT_MAX_CHARS)
    source_text, truncated = build_source_text(req.query, texts)
    extraction_failed = False
    try:
        records, dropped = await asyncio.to_thread(extract_records, source_text)
    except ExtractionError:
        records, dropped, extraction_failed = [], [], True
    suggested_type = await asyncio.to_thread(detect_report_type, req.query) or "general"
    word_count = len((req.query or "").split())
    if suggested_type == "general" and word_count <= 18 and len(records) <= 3 and not extraction_failed:
        path = "simple"
    elif suggested_type in ("financial_ledger", "scientific_research") or len(records) >= 8:
        path = "deep"
    else:
        path = "standard"
    return {
        "suggested_type": suggested_type,
        "suggested_execution_path": path,
        "working_title": (req.query or "").strip().replace("\n", " ")[:110] or "Report",
        "records": records,
        "dropped_count": len(dropped),
        "truncated": truncated,
        "extraction_failed": extraction_failed,
    }


@router.post("/report/run/stream")
@limiter.limit("10/minute")
async def report_run_stream(request: Request, req: ReportRunRequest,
                            user: User = Depends(get_current_user),
                            db: DBSession = Depends(get_db)):
    request_id = req.request_id
    turn_id = str(uuid.uuid4())
    chat_record = _get_or_create_chat(db, user, req.session_id, req.query, req.chat_id)
    chat_record.kind = "report"
    chat_id = str(chat_record.id)
    _persist_message(db, chat_record, "user", req.query, status="complete")
    assistant_message = _create_message(db, chat_record, "assistant", status="generating")
    message_uuid = assistant_message.id
    message_id = str(message_uuid)
    user_id = user.id
    history: list[dict] = []
    previous = previous_papers_from_db(db, user.id, chat_record)

    existing_report = None
    existing_sections: list[dict] = []
    if req.chat_id:
        existing_report = db.scalar(select(Report).where(
            Report.chat_id == chat_record.id, Report.user_id == user.id,
            Report.status == "paused",
        ))
        if existing_report:
            existing_sections = [
                {"section_id": section.section_key, "title": section.title, "content": section.content}
                for section in db.scalars(select(ReportSection).where(
                    ReportSection.report_id == existing_report.id
                ).order_by(ReportSection.position.asc()))
            ]
            pending_keys = {item["id"] for item in (existing_report.plan or []) if item.get("status") != "done"}
            req.sections = [
                StructureSectionInput(section_id=section["section_id"], title=section["title"])
                for section in existing_sections if section["section_id"] in pending_keys
            ]
            if not req.sections:
                _update_message(db, assistant_message, "", status="stopped")
                raise HTTPException(status_code=409, detail="Report is already complete.")
    sections_in = [StructureSection(**s.model_dump()) for s in req.sections]
    plan = structure_to_plan(sections_in)
    contracts = structure_to_contracts(sections_in)
    report_type = req.report_type or "general"
    title = req.title or " ".join(req.query.split())[:110]
    durable_report = existing_report or Report(
        session_id=uuid.UUID(req.session_id),
        chat_id=chat_record.id,
        user_id=user.id,
        title=title,
        status="running",
        plan=[{"id": s.section_id, "title": s.title, "status": "pending"} for s in sections_in],
    )
    if not existing_report:
        db.add(durable_report)
        db.flush()
        for position, section in enumerate(sections_in):
            db.add(ReportSection(
                report_id=durable_report.id,
                section_key=section.section_id,
                title=section.title,
                kind=classify(section.section_id, section.title),
                position=position,
            ))
        db.commit()
    else:
        durable_report.status = "running"
        db.commit()
    durable_report_id = durable_report.id

    chat_req = ChatRequest(
        query=req.query, session_id=req.session_id, chat_id=chat_id, turn_id=turn_id,
        evidence_mode=req.evidence_mode, response_mode="researched",
        report_mode=True, report_type=report_type if report_type in (
            "scientific_research", "field_survey", "business_operational",
            "financial_ledger", "technical_project", "general") else "general",
        report_title=title,
        confirmed_source_records=req.confirmed_source_records,
    )
    state = _build_initial_state(chat_req, req.session_id, turn_id, history, previous)
    state.update({
        "report_section_plan": plan,
        "report_section_contracts": contracts,
        "report_structure_approved": True,
        "report_structure_draft": req.analysis,
        "report_guideline_text": req.guideline_text,
        "report_brief": build_brief(req.query, req.evidence_mode, report_type, title),
        "report_execution_path": req.execution_path or "standard",
        "report_title": title,
    })

    async def generation_stream():
        db_gen = get_db()
        db2 = next(db_gen)
        msg = db2.get(Message, message_uuid)
        cancellation.register(request_id)
        status_steps: list[dict] = []
        finished = False
        try:
            loop = asyncio.get_running_loop()
            bridge_register(request_id, loop)
            state["_request_id"] = request_id
            state["_streaming_enabled"] = True
            state["_cancel_check"] = lambda: cancellation.is_cancelled(request_id)
            t0 = time.time()
            graph_error: list = []

            async def _run_graph():
                try:
                    async for update in research_graph.astream(state, stream_mode="updates"):
                        if cancellation.is_cancelled(request_id):
                            return
                        for node_name, delta in update.items():
                            if not isinstance(delta, dict):
                                continue
                            state.update(delta)
                            bridge_push(request_id, ("progress", node_name, delta))
                    bridge_push(request_id, ("graph_done", None))
                except Exception as e:
                    log_print(f"[report_run] graph failed:\n{traceback.format_exc()}")
                    graph_error.append(e)
                    bridge_push(request_id, ("graph_done", None))

            graph_task = asyncio.create_task(_run_graph())
            last_sent = time.time()
            while True:
                if cancellation.is_cancelled(request_id):
                    yield sse_event("cancelled")
                    return
                event = await bridge_get(request_id, timeout=0.15)
                if event is None:
                    if graph_task.done():
                        break
                    if time.time() - last_sent > 15:
                        last_sent = time.time()
                        yield sse_event("ping")
                    continue
                last_sent = time.time()
                etype = event[0]
                if etype == "progress":
                    node_name, delta = event[1], event[2]
                    detail = (delta or {}).get("detail") if node_name == "report_writer" else None
                    step = progress_event(node_name, detail=detail, evidence_mode=req.evidence_mode)
                    try:
                        status_steps.append(json.loads(step[len("data:"):].strip()))
                    except Exception:
                        pass
                    yield step
                elif etype == "report_section_draft":
                    _, mid, sec_title, content = event
                    if mid in rs.SKIP_IDS:
                        continue
                    content = strip_matching_heading(content or "", sec_title or "")
                    row = db2.scalar(select(ReportSection).where(
                        ReportSection.report_id == durable_report_id,
                        ReportSection.section_key == mid,
                    ))
                    if row:
                        row.status = "running"
                        row.content = content or ""
                        report_row = db2.get(Report, durable_report_id)
                        report_row.plan = [
                            {**item, "status": "running" if item.get("id") == mid else item.get("status", "pending")}
                            for item in (report_row.plan or [])
                        ]
                        db2.commit()
                    yield sse_event("report_section", section_id=mid,
                                    title=sec_title, markdown=content or "", final=False)
                elif etype == "section":
                    mid, content = event[1], event[2]
                    if mid in rs.SKIP_IDS:
                        continue
                    row = db2.scalar(select(ReportSection).where(
                        ReportSection.report_id == durable_report_id,
                        ReportSection.section_key == mid,
                    ))
                    content = strip_matching_heading(content or "", row.title if row else "")
                    if row:
                        row.status = "done"
                        row.content = content or ""
                        report_row = db2.get(Report, durable_report_id)
                        report_row.plan = [
                            {**item, "status": "done" if item.get("id") == mid else item.get("status", "pending")}
                            for item in (report_row.plan or [])
                        ]
                        db2.commit()
                    yield sse_event("report_section", section_id=mid,
                                    markdown=content or "", final=True)
                elif etype == "graph_done":
                    break
            await graph_task
            if graph_error:
                report_row = db2.get(Report, durable_report_id)
                report_row.status = "failed"
                report_row.error_message = str(graph_error[0])
                db2.commit()
                _update_message(db2, msg, "", status="failed", citations={"status_steps": status_steps})
                yield sse_event("error", message="Something went wrong while generating this report.")
                return

            ranked = state.get("ranked_papers") or []
            references = _safe_reference_entries(state.get("references") or [])
            id_map = paper_id_to_ref_id_map(ranked, [r.model_dump() for r in references])
            numberer = CitationNumberer(id_map)
            final_sections = []
            for s in state.get("section_outputs") or []:
                final_sections.append({
                    "section_id": s.get("module_id") or s.get("section_id"),
                    "title": s.get("title"),
                    "content": numberer.rewrite(s.get("content") or ""),
                    "confidence": s.get("confidence", "medium"),
                })
            if existing_sections:
                generated = {section["section_id"] for section in final_sections}
                final_sections = [
                    section for section in existing_sections
                    if section["section_id"] not in generated
                ] + final_sections
            final_sections = [s for s in final_sections if s["section_id"] not in rs.SKIP_IDS]
            for s in final_sections:
                s["content"] = strip_matching_heading(s["content"], s["title"] or "")
            report_obj = db2.get(Report, durable_report_id)
            rs.mirror(db2, report_obj, final_sections)
            report_version = report_obj.version
            final_sections = rs.section_dicts(db2, report_obj)
            answer = sanitize_for_web_preserving_math(state.get("final_answer") or "")
            cited_ids = {str(x) for x in (state.get("cited_paper_ids") or [])}
            papers_for_save = ranked
            if cited_ids and ranked:
                filtered = [p for i, p in enumerate(ranked) if str(i) in cited_ids]
                papers_for_save = filtered or ranked
            sources = []
            ref_to_paper = {int(rid): int(pid) for pid, rid in id_map.items()}
            for r in references:
                pid = ref_to_paper.get(int(r.id))
                excerpt = (ranked[pid].get("summary") or "")[:900] if pid is not None and pid < len(ranked) else ""
                sources.append({"id": r.id, "title": r.title, "excerpt": excerpt})
            artifact = {
                "title": state.get("report_title") or title,
                "query": req.query,
                "structure": [s.model_dump() for s in sections_in],
                "sections": final_sections,
                "references": [r.model_dump() for r in references],
                "sources": sources,
                "records": [r.model_dump() for r in (req.confirmed_source_records or [])],
                "evidence_mode": req.evidence_mode,
                "report_type": report_type,
                "paper_links": [p.get("link") for p in ranked if p.get("link")],
                "analysis": req.analysis,
            }
            payload = {
                "turn_id": turn_id, "chat_id": chat_id, "message_id": message_id,
                "version": report_version, "title": artifact["title"], "answer": answer,
                "references": [r.model_dump() for r in references],
                "sections": final_sections,
                "papers": [p.model_dump() for p in _build_paper_results(ranked)],
                "method_note": state.get("method_note"),
                "disclaimer": get_disclaimer(),
                "kinds": kind_caps(),
            }
            yield sse_event("result", payload=payload)
            citations_payload = {
                "references": [r.model_dump() for r in references],
                "status_steps": status_steps,
                "report_mode": True,
                "report_artifact": artifact,
                "evidence_mode": req.evidence_mode,
                "source_query": req.query,
                "paper_links": artifact["paper_links"],
            }
            _update_message(db2, msg, answer, status="complete", citations=citations_payload)
            report_row = db2.get(Report, durable_report_id)
            report_row.status = "completed"
            report_row.references = [r.model_dump() for r in references]
            report_row.plan = [
                {**item, "status": "done"} for item in (report_row.plan or [])
            ]
            db2.commit()
            finished = True
            try:
                await asyncio.to_thread(save_papers, db2, user_id, req.session_id,
                                        papers_for_save, chat_id=chat_id)
            except Exception as e:
                log_print(f"[report_run] save_papers failed: {type(e).__name__}: {e}")
            filename = await asyncio.to_thread(generate_filename, turn_id, answer)
            if filename:
                yield sse_event("filename", filename=filename)
            yield sse_event("done")
        finally:
            if not finished and msg.status == "generating":
                report_row = db2.get(Report, durable_report_id)
                if report_row:
                    report_row.status = "paused"
                    report_row.plan = [
                        {**item, "status": "pending" if item.get("status") == "running" else item.get("status", "pending")}
                        for item in (report_row.plan or [])
                    ]
                    running = db2.scalars(select(ReportSection).where(
                        ReportSection.report_id == durable_report_id,
                        ReportSection.status == "running",
                    )).all()
                    for section in running:
                        section.status = "pending"
                    db2.commit()
                _update_message(db2, msg, "", status="stopped", citations={"status_steps": status_steps})
            bridge_cleanup(request_id)
            cancellation.cleanup(request_id)
            db_gen.close()

    background_jobs.start(message_id, generation_stream)
    return StreamingResponse(background_jobs.stream(message_id), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@router.get("/report/latest/{session_id}")
async def report_latest(session_id: str, user: User = Depends(get_current_user),
                        db: DBSession = Depends(get_db)):
    try:
        sid = uuid.UUID(session_id)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Invalid session identifier.") from exc
    owned = db.scalar(select(ResearchSession).where(
        ResearchSession.id == sid, ResearchSession.user_id == user.id))
    if not owned:
        raise HTTPException(status_code=404, detail="Session not found.")
    rows = db.scalars(
        select(Message)
        .join(Chat, Message.chat_id == Chat.id)
        .where(Chat.session_id == sid, Chat.user_id == user.id,
               Message.role == "assistant", Message.status == "complete")
        .order_by(Message.created_at.desc()).limit(15)
    ).all()
    for m in rows:
        art = (m.citations or {}).get("report_artifact")
        if art:
            report = rs.get_report(db, m.chat_id, user.id)
            if report:
                art = rs.build_artifact(db, m, report)
            return {"chat_id": str(m.chat_id), "message_id": str(m.id),
                    "artifact": art, "created_at": m.created_at.isoformat(),
                    "status_steps": (m.citations or {}).get("status_steps") or []}
    return None


@router.get("/report/list/{session_id}")
async def report_list(session_id: str, user: User = Depends(get_current_user),
                      db: DBSession = Depends(get_db)):
    try:
        sid = uuid.UUID(session_id)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Invalid session identifier.") from exc
    owned = db.scalar(select(ResearchSession).where(
        ResearchSession.id == sid, ResearchSession.user_id == user.id))
    if not owned:
        raise HTTPException(status_code=404, detail="Session not found.")
    durable = db.scalars(select(Report).where(
        Report.session_id == sid, Report.user_id == user.id
    ).order_by(Report.updated_at.desc())).all()
    durable_out = []
    for report in durable:
        message = db.scalar(select(Message).where(
            Message.chat_id == report.chat_id, Message.role == "assistant"
        ).order_by(Message.created_at.desc()))
        if not message:
            continue
        durable_out.append({
            "chat_id": str(report.chat_id),
            "message_id": str(message.id),
            "title": report.title or "Untitled report",
            "created_at": report.created_at.isoformat(),
            "updated_at": report.updated_at.isoformat(),
            "status": report.status,
            "completed_sections": sum(1 for item in (report.plan or []) if item.get("status") == "done"),
            "total_sections": len(report.plan or []),
        })
    seen = {d["chat_id"] for d in durable_out}
    legacy = db.scalars(
        select(Message).join(Chat, Message.chat_id == Chat.id).where(
            Chat.session_id == sid, Chat.user_id == user.id, Chat.kind == "report",
            Chat.deleted_at.is_(None), Message.role == "assistant")
        .order_by(Message.created_at.desc())).all()
    for m in legacy:
        art = (m.citations or {}).get("report_artifact")
        if not art or str(m.chat_id) in seen:
            continue
        seen.add(str(m.chat_id))
        durable_out.append({
            "chat_id": str(m.chat_id), "message_id": str(m.id),
            "title": art.get("title") or "Report", "created_at": m.created_at.isoformat(),
            "updated_at": (m.chat.updated_at or m.created_at).isoformat(),
        })
    return sorted(durable_out, key=lambda x: x["updated_at"], reverse=True)


@router.get("/report/{session_id}/message/{message_id}")
async def report_get(session_id: str, message_id: str,
                     user: User = Depends(get_current_user),
                     db: DBSession = Depends(get_db)):
    try:
        sid = uuid.UUID(session_id)
        mid = uuid.UUID(message_id)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Invalid identifier.") from exc
    msg = db.get(Message, mid)
    if (not msg or msg.chat.user_id != user.id or msg.chat.session_id != sid
            or msg.chat.kind != "report"):
        raise HTTPException(status_code=404, detail="Report not found.")
    art = (msg.citations or {}).get("report_artifact")
    durable = rs.get_report(db, msg.chat_id, user.id)
    if durable:
        art = rs.build_artifact(db, msg, durable)
    if not art:
        raise HTTPException(status_code=404, detail="Report not found.")
    return {"chat_id": str(msg.chat_id), "message_id": str(msg.id),
            "artifact": art, "created_at": msg.created_at.isoformat(),
            "status_steps": (msg.citations or {}).get("status_steps") or []}


@router.delete("/report/{session_id}/chat/{chat_id}")
async def report_delete(session_id: str, chat_id: str,
                        user: User = Depends(get_current_user),
                        db: DBSession = Depends(get_db)):
    try:
        sid = uuid.UUID(session_id)
        cid = uuid.UUID(chat_id)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Invalid identifier.") from exc
    chat = db.scalar(select(Chat).where(
        Chat.id == cid, Chat.session_id == sid,
        Chat.user_id == user.id, Chat.kind == "report"))
    if not chat:
        raise HTTPException(status_code=404, detail="Report not found.")
    links = list(db.scalars(select(LibraryPaper.link).where(
        LibraryPaper.session_id == sid, LibraryPaper.chat_id == cid)))
    db.delete(chat) 
    db.commit()
    if links:
        still_live = set(db.scalars(select(LibraryPaper.link).where(
            LibraryPaper.session_id == sid, LibraryPaper.link.in_(links))))
        for link in links:
            if link in still_live:
                continue
            try:
                vector_store.delete_paper(link, session_id)
            except Exception as e:
                log_print(f"[report_delete] vector purge failed for {link}: {type(e).__name__}: {e}")
            try:
                graph_store.delete_paper(link)
            except Exception as e:
                log_print(f"[report_delete] graph purge failed for {link}: {type(e).__name__}: {e}")
    return {"ok": True}


@router.patch("/report/sections")
async def report_patch_sections(req: ReportPatchRequest,
                                user: User = Depends(get_current_user),
                                db: DBSession = Depends(get_db)):
    msg = _own_message(db, user, req.chat_id, req.message_id)
    report = rs.ensure_report(db, msg, user.id)
    rs.check_version(report, req.base_version)
    rs.apply_patch(db, report, req.sections, sanitize_report_html,
                   title=req.title, title_html=req.title_html)
    answer = _persist(db, msg, report)
    return {"ok": True, "answer": answer, "version": report.version}


def _wc(t: str) -> int:
    return len((t or "").split())

def _norm(t: str) -> str:
    return re.sub(r"\s+", " ", t or "").strip()

_SKIP_WHY = {"failed": "model error", "too_short": "output too short", "unchanged": "no change produced"}


def _summarize(changed: list[dict], skipped: list[dict], res) -> tuple[str, str]:
    bits: list[str] = []
    if changed:
        bits.append("Updated " + ", ".join(
            f"{c['title'] or 'Untitled'} ({c['words_before']} → {c['words_after']} words)" for c in changed) + ".")
    bits += res.sentences()
    blocked = ([f"{k['title'] or 'Untitled'} ({_SKIP_WHY[k['reason']]})" for k in skipped]
               + [f"{k['title']} ({k['reason']})" for k in res.rejected])
    if blocked:
        bits.append(("Skipped " if (changed or res.mutated) else "Couldn't change ") + ", ".join(blocked) + ".")
    if changed or res.mutated:
        return "done", " ".join(bits)
    if skipped and not res.rejected and all(k["reason"] == "failed" for k in skipped):
        return "failed", "The rewrite failed. Your report was not modified. Please try again."
    return "nochange", (" ".join(bits) + " Try a more specific instruction.") if bits else "No changes made."


def _structure_view(sections: list[dict]) -> list[dict]:
    return [{"section_id": s["section_id"], "title": s["title"], "kind": s.get("kind") or "body"} for s in sections]


def _planner_prompt(req, sections, conversation, guideline, extra_ctx) -> str:
    return (
        f"INSTRUCTION: {req.instruction}\nSECTIONS:\n{inventory(sections)}\n"
        f"REPORT CHAT MEMORY:\n{conversation[-12:]}\n"
        + (f"GUIDELINE:\n{guideline[:3000]}\n" if req.guideline_text else "")
        + (f"NEW DATA PREVIEW:\n{extra_ctx[:1500]}\n" if extra_ctx and (req.has_upload or req.data_text) else "")
        + plan_schema())


async def _attach_context(req: ReportRefineRequest, msg, art: dict) -> str:
    new_material = req.has_upload or bool(req.data_text)
    texts: list[str] = []
    if new_material or art.get("has_uploads"):
        texts += await asyncio.to_thread(
            load_uploaded_full_text, str(msg.chat.session_id), settings.REPORT_EXTRACT_MAX_CHARS)
    if req.data_text:
        texts.append(req.data_text)
    if req.guideline_text:
        art["guideline_text"] = req.guideline_text[:20000]
    if not texts:
        return ""
    src, _ = build_source_text(req.instruction, texts)
    if new_material:
        try:
            new, _ = await asyncio.to_thread(extract_records, src)
        except ExtractionError:
            new = []
        recs = list(art.get("records") or [])
        have = {(r.get("field_name"), r.get("value_raw")) for r in recs}
        for r in new:
            d = r if isinstance(r, dict) else r.model_dump()
            if (d.get("field_name"), d.get("value_raw")) not in have:
                recs.append(d)
        art["records"] = recs
        art["has_uploads"] = True
        art["evidence_mode"] = "blended"
    return src


@router.post("/report/refine/stream")
@limiter.limit("20/minute")
async def report_refine_stream(request: Request, req: ReportRefineRequest,
                               user: User = Depends(get_current_user),
                               db: DBSession = Depends(get_db)):
    msg = _own_message(db, user, req.chat_id, req.message_id)
    message_id = req.message_id
    cit = dict(msg.citations or {})
    art = dict(cit.get("report_artifact") or {})
    if not art:
        raise HTTPException(status_code=404, detail="Report not found.")
    extra_ctx = await _attach_context(req, msg, art)
    guideline = art.get("guideline_text") or ""
    report = rs.ensure_report(db, msg, user.id)
    sections = rs.section_dicts(db, report)
    before_ids = {s["section_id"] for s in sections}
    conversation = [{"role": r.role, "content": r.content} for r in db.scalars(
        select(ReportConversationMessage).where(ReportConversationMessage.report_id == report.id)
        .order_by(ReportConversationMessage.created_at.asc()))]
    conversation.append({"role": "user", "content": req.instruction})
    sources = art.get("sources") or []
    texts_by_id = {str(s["id"]): f"{s.get('title','')}. {s.get('excerpt','')}" for s in sources}
    extra = "\n".join([str(r.get("value_raw") or r.get("value") or "")
                       for r in (art.get("records") or [])] + [art.get("query") or "", extra_ctx])
    ctx_block = ((f"ATTACHED MATERIAL (authoritative; use exact figures, never invent):\n{extra_ctx[:12000]}\n\n" if extra_ctx else "")
                 + (f"GUIDELINE:\n{guideline[:4000]}\n\n" if guideline else ""))
    cancellation.register(req.request_id)

    async def event_stream():
        changed: list[dict] = []
        skipped: list[dict] = []
        cancelled = False

        def finish_early(status: str, text: str):
            _commit_refine(db, msg, report, art, sections, before_ids, {}, set(),
                           req.instruction, status, text, [])
            return text

        try:
            yield sse_event("progress", label="Understanding your request")
            guide_titles = extract_guide_titles(guideline)
            guide_summary = guide_diff(sections, guide_titles) if guide_titles else {"added": [], "kept": [], "removed": []}
            for added_title in guide_summary["added"]:
                sections.append({"section_id": f"s_{uuid.uuid4().hex[:8]}", "title": added_title,
                                 "kind": classify(None, added_title), "content": "", "confidence": "medium"})
            if guide_titles:
                yield sse_event("report_structure", sections=_structure_view(sections), summary=guide_summary)

            try:
                raw = await asyncio.to_thread(
                    get_llm(temperature=0, task="fast").invoke_json_mode,
                    [SystemMessage(content=PLANNER_SYSTEM),
                     HumanMessage(content=_planner_prompt(req, sections, conversation, guideline, extra_ctx))],
                    config={"timeout": 8},
                )
                ops = parse_ops(raw)
            except Exception as e:
                log_print(f"[refine] planner failed: {type(e).__name__}: {e}")
                text = finish_early("failed", "I couldn't interpret that request. Please try again.")
                yield sse_event("refine_done", status="failed", changed=[], summary=text, version=report.version)
                yield sse_event("done")
                return

            res = execute(ops, sections)
            sections[:] = res.sections
            by_id = {s["section_id"]: s for s in sections}

            if not (res.mutated or res.rewrite or res.rejected):
                names = ", ".join((s["title"] or "(untitled)") for s in sections
                                  if get_kind(s.get("kind")).ai_rewritable)
                text = finish_early("nochange", f"I couldn't tell what to change. Name a section: {names}.")
                yield sse_event("refine_done", status="nochange", changed=[], summary=text, version=report.version)
                yield sse_event("done")
                return

            if res.mutated:
                yield sse_event("report_structure", sections=_structure_view(sections))
            if res.rewrite:
                yield sse_event("refine_plan",
                                sections=[{"section_id": i, "title": by_id[i]["title"]} for i in res.rewrite])

            listing = outline(sections)
            llm = get_llm(temperature=0, task="strong")
            allowed = ", ".join(texts_by_id.keys()) or "none"

            for sid in res.rewrite:
                if cancellation.is_cancelled(req.request_id):
                    cancelled = True
                    break
                sec = by_id[sid]
                yield sse_event("progress", label=f"Rewriting {sec['title'] or 'section'}")
                before = sec["content"]
                if sid in res.briefs:
                    prompt = (
                        f"REPORT TITLE: {art.get('title','')}\nNEW SECTION: {sec['title']}\nPURPOSE: {res.briefs[sid]}\n"
                        f"OTHER SECTIONS:\n{listing}\n\n{ctx_block}USER INSTRUCTION: {req.instruction}\n\n"
                        f"Write this new section only. Keep every user-provided number exactly as written. "
                        f"Keep citation markers [N] only with N in {{{allowed}}}. Body content only, no heading, no <think>.")
                else:
                    prompt = (
                        f"REPORT TITLE: {art.get('title','')}\nSECTION: {sec['title']}\n"
                        f"CURRENT CONTENT:\n{before}\n\n{ctx_block}"
                        f"USER INSTRUCTION: {req.instruction}\n\n"
                        f"Rewrite ONLY this section to satisfy the instruction. "
                        f"The result MUST visibly differ from the current content; never return it unchanged.\n"
                        f"Keep every user-provided number exactly as written. "
                        f"Keep citation markers [N] only with N in {{{allowed}}}; cite only what the source states. "
                        f"Body content only, no heading, no <think>.")
                try:
                    out = await asyncio.to_thread(
                        llm.invoke,
                        [SystemMessage(content="You rewrite one report section. Markdown only."),
                         HumanMessage(content=prompt)],
                        config={"timeout": settings.REPORT_SECTION_TIMEOUT_DEEP},
                    )
                    new = (out.content or "").strip()
                except Exception as e:
                    log_print(f"[refine] section {sid} failed: {type(e).__name__}: {e}")
                    skipped.append({"section_id": sid, "title": sec["title"], "reason": "failed"})
                    continue
                if len(new.split()) < 15:
                    skipped.append({"section_id": sid, "title": sec["title"], "reason": "too_short"})
                    continue
                if texts_by_id:
                    new, _ = ground_text(new, texts_by_id, None,
                                         numeric_check=getattr(settings, "GROUNDING_NUMERIC_CHECK_ENABLED", True),
                                         extra_text=extra)
                if _norm(new) == _norm(before):
                    skipped.append({"section_id": sid, "title": sec["title"], "reason": "unchanged"})
                    continue
                sec["content"] = rs.safe_strip(new, sec["title"])
                sec.pop("html", None)
                changed.append({"section_id": sid, "title": sec["title"],
                                "words_before": _wc(before), "words_after": _wc(new)})
                yield sse_event("report_section", section_id=sid, title=sec["title"], markdown=new, final=True)

            kept = [s for s in sections
                    if not (s["section_id"] in res.added and not get_kind(s.get("kind")).derived
                            and not (s["content"] or "").strip())]
            pruned = len(kept) != len(sections)
            sections[:] = kept
            alive = {s["section_id"] for s in sections}
            res.added = {i: t for i, t in res.added.items() if i in alive}
            by_id = {s["section_id"]: s for s in sections}

            status, summary = _summarize(changed, skipped, res)
            if cancelled:
                summary = "Stopped. " + (summary if (changed or res.mutated) else "No changes were saved.")
            contents = {c["section_id"]: by_id[c["section_id"]]["content"] for c in changed}
            answer = _commit_refine(db, msg, report, art, sections, before_ids, contents, set(res.cleared),
                                    req.instruction, status, summary, changed)
            for i in res.cleared:
                if i in by_id:
                    yield sse_event("report_section", section_id=i, title=by_id[i]["title"], markdown="", final=True)
            if pruned:
                yield sse_event("report_structure", sections=_structure_view(sections))
            if cancelled:
                yield sse_event("refine_done", status=status, changed=changed, summary=summary, version=report.version)
                yield sse_event("cancelled")
                return
            if changed:
                yield sse_event("result", payload={"answer": answer, "changed": [c["section_id"] for c in changed]})
            yield sse_event("refine_done", status=status, changed=changed, summary=summary, version=report.version)
            yield sse_event("done")
        finally:
            cancellation.cleanup(req.request_id)

    return StreamingResponse(event_stream(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@router.post("/report/guideline-text")
@limiter.limit("20/minute")
async def report_guideline_text(request: Request, file: UploadFile = File(...),
                                user: User = Depends(get_current_user)):
    data = await file.read()
    if len(data) > 15 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="File too large.")

    def _extract() -> str:
        from pypdf import PdfReader
        return "\n".join((p.extract_text() or "") for p in PdfReader(io.BytesIO(data)).pages[:30])

    try:
        text = await asyncio.to_thread(_extract)
    except Exception:
        text = ""
    return {"text": text[:20000]}


class ReportFromChatRequest(BaseModel):
    session_id: str
    message_id: str
    title: Optional[str] = None


def _split_sections(content: str) -> list[dict]:
    out: list[dict] = []
    title = "Overview"
    buf: list[str] = []
    for line in (content or "").splitlines():
        if line.startswith("## "):
            if buf and "".join(buf).strip():
                out.append({"title": title, "content": "\n".join(buf).strip()})
            title = line[3:].strip() or "Section"
            buf = []
        else:
            buf.append(line)
    if buf and "".join(buf).strip():
        out.append({"title": title, "content": "\n".join(buf).strip()})
    return out or [{"title": "Answer", "content": (content or "").strip()}]


@router.post("/report/from-chat")
@limiter.limit("20/minute")
async def report_from_chat(request: Request, req: ReportFromChatRequest,
                           user: User = Depends(get_current_user),
                           db: DBSession = Depends(get_db)):
    try:
        sid = uuid.UUID(req.session_id)
        mid = uuid.UUID(req.message_id)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Invalid identifier.") from exc
    msg = db.get(Message, mid)
    if not msg or msg.chat.user_id != user.id or msg.chat.session_id != sid:
        raise HTTPException(status_code=404, detail="Message not found.")
    if msg.role != "assistant" or not (msg.content or "").strip():
        raise HTTPException(status_code=400, detail="This answer cannot be transferred.")

    prior = db.scalars(
        select(Message).join(Chat, Message.chat_id == Chat.id).where(
            Chat.session_id == sid, Chat.user_id == user.id,
            Chat.kind == "report", Chat.deleted_at.is_(None),
            Message.role == "assistant",
        ).order_by(Message.created_at.desc())
    ).all()
    for m in prior:
        if (m.citations or {}).get("source_message_id") == req.message_id:
            return {"chat_id": str(m.chat_id), "message_id": str(m.id)}

    cit = msg.citations or {}
    references = cit.get("references") or []
    source_query = cit.get("source_query") or msg.chat.title or "Transferred answer"
    sections = [
        {"section_id": f"s_{uuid.uuid4().hex[:8]}", "title": s["title"][:120],
         "content": s["content"], "confidence": "medium"}
        for s in _split_sections(msg.content)
    ]
    title = (req.title or msg.chat.title or "Report").strip()[:110] or "Report"
    chat_record = Chat(id=uuid.uuid4(), session_id=sid, user_id=user.id,
                       title=f"Report: {title}", kind="report")
    db.add(chat_record)
    db.flush()
    _persist_message(db, chat_record, "user", f"Transfer answer to report: {source_query}", status="complete")
    assistant_message = _create_message(db, chat_record, "assistant", status="complete")

    links = [r.get("link") for r in references if isinstance(r, dict) and r.get("link")]
    summaries: dict[str, str] = {}
    if links:
        rows = db.scalars(select(LibraryPaper).where(
            LibraryPaper.session_id == sid, LibraryPaper.link.in_(links))).all()
        for row in rows:
            text = getattr(row, "summary", None) or (getattr(row, "paper_metadata", None) or {}).get("summary") or ""
            if text and row.link not in summaries:
                summaries[row.link] = text[:900]
    sources = [{"id": r.get("id"), "title": r.get("title", ""),
                "excerpt": summaries.get(r.get("link")) or r.get("why_cited") or ""}
               for r in references if isinstance(r, dict)]

    artifact = {
        "title": title, "query": source_query, "structure": [], "sections": sections,
        "references": references, "sources": sources, "records": [],
        "evidence_mode": cit.get("evidence_mode") or "literature",
        "report_type": "general", "paper_links": cit.get("paper_links") or [],
        "analysis": None,
        "source_message_id": req.message_id,
    }
    answer = _rebuild_answer(artifact)
    _update_message(db, assistant_message, answer, status="complete", citations={
        "references": references, "status_steps": [], "report_mode": True,
        "report_artifact": artifact, "evidence_mode": artifact["evidence_mode"],
        "source_query": source_query, "paper_links": artifact["paper_links"],
        "source_message_id": req.message_id,
    })
    report = Report(session_id=sid, chat_id=chat_record.id, user_id=user.id, title=title,
                    status="completed", references=references,
                    plan=[{"id": s["section_id"], "title": s["title"], "status": "done"} for s in sections])
    db.add(report)
    db.flush()
    for pos, s in enumerate(sections):
        db.add(ReportSection(report_id=report.id, section_key=s["section_id"],
                             title=s["title"], content=s["content"], position=pos, status="done",
                             kind=classify(s["section_id"], s["title"])))
    db.commit()
    return {"chat_id": str(chat_record.id), "message_id": str(assistant_message.id)}


def _rebuild_answer(art: dict) -> str:
    parts = [f"# {art.get('title') or 'Report'}\n"]
    for s in art.get("sections") or []:
        parts.append(f"## {s.get('title')}\n\n{s.get('content')}\n")
    return "\n".join(parts).strip()


def _log_turn(art: dict, instruction: str, status: str, summary: str, changed: list[dict]) -> None:
    log = list(art.get("refine_log") or [])[-49:]
    log.append({"instruction": instruction, "status": status, "summary": summary,
                "changed": changed, "ts": datetime.now(timezone.utc).isoformat()})
    art["refine_log"] = log

def _persist(db, msg, report, art: dict | None = None) -> str:
    built = rs.build_artifact(db, msg, report, art)
    answer = _rebuild_answer(built)
    cit = dict(msg.citations or {})
    cit["report_artifact"] = built
    _update_message(db, msg, answer, citations=cit)
    return answer


def _commit_refine(db, msg, report, art, sections, before_ids, contents, cleared,
                   instruction, status, summary, changed) -> str:
    db.refresh(report)
    final_ids = [s["section_id"] for s in sections]
    rs.apply_refine(db, report, contents=contents,
                    added=[s for s in sections if s["section_id"] not in before_ids],
                    removed=before_ids - set(final_ids), order=final_ids, cleared=cleared)
    rs.append_turn(db, report, "user", instruction)
    rs.append_turn(db, report, "assistant", summary)
    _log_turn(art, instruction, status, summary, changed)
    return _persist(db, msg, report, art)
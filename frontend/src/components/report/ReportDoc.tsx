"use client";
import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { api, ApiError } from "@/lib/api";
import type { ReportRunResult, KindCaps, KindRegistry } from "@/lib/types";
import { useLatest } from "@/lib/useLatest";

export type RefEntry = ReportRunResult["references"][number];

export type { KindCaps, KindRegistry };

const BODY: KindCaps = {
  default_title: "", derived: false, ai_rewritable: true, clearable: true,
  removable: true, singleton: false, trailing: false, exports: true,
};
export const capsOf = (reg: KindRegistry, kind?: string): KindCaps => reg[kind ?? "body"] ?? BODY;

export type ModelSection = {
  section_id: string; kind?: string; title: string; titleHtml?: string; markdown: string; html?: string;
};

export type DocCtx = { refs: RefEntry[] };

export type ExportBlock = { id: string; title: string; titleHtml?: string; markdown: string; html?: string };

export type KindRenderer = {
  hasData: (ctx: DocCtx) => boolean;
  view: (ctx: DocCtx) => ReactNode;
  markdown: (ctx: DocCtx) => string;
  html: (ctx: DocCtx) => string;
};

export function toExportBlocks(sections: ModelSection[], ctx: DocCtx, reg: KindRegistry): ExportBlock[] {
  const out: ExportBlock[] = [];
  for (const s of sections) {
    const c = capsOf(reg, s.kind);
    if (!c.exports) continue;
    const r = c.derived ? KIND_RENDERERS[s.kind ?? ""] : undefined;
    const fromData = !!r && r.hasData(ctx);
    const b: ExportBlock = {
      id: s.section_id, title: s.title, titleHtml: s.titleHtml,
      markdown: fromData ? r!.markdown(ctx) : s.markdown,
      html: fromData ? r!.html(ctx) : s.html,
    };
    if (b.title.trim() || b.markdown.trim() || b.html) out.push(b);
  }
  return out;
}

export const refText = (r: RefEntry) => {
  const au = r.authors?.length ? r.authors.slice(0, 3).join(", ") + (r.authors.length > 3 ? " et al." : "") : "";
  const yr = r.published ? ` (${String(r.published).slice(0, 4)})` : "";
  return { head: `[${r.id}] ${au}${yr}${au || yr ? ". " : ""}${r.title}.`, link: r.link };
};


const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const KIND_RENDERERS: Record<string, KindRenderer> = {
  references: {
    hasData: ({ refs }) => refs.length > 0,
    view: ({ refs }) => (
      <div>
        {refs.map((r) => {
          const t = refText(r);
          return (
            <p key={r.id} id={`rp-ref-${r.id}`} className="rp-ref">
              {t.head} <a href={r.link} target="_blank" rel="noopener noreferrer">{r.link}</a>
            </p>
          );
        })}
      </div>
    ),
    markdown: ({ refs }) => refs.map((r) => { const t = refText(r); return `${t.head} ${t.link}  `; }).join("\n"),
    html: ({ refs }) => refs.map((r) => { const t = refText(r); return `<p>${esc(t.head)} <a href="${esc(t.link)}">${esc(t.link)}</a></p>`; }).join(""),
  },
};


export type SectionPatch = { section_id: string; content?: string; title?: string; html?: string; title_html?: string };
export type Pending = { title?: string; title_html?: string; sections: Map<string, SectionPatch> };

type Opts = {
  target: { chatId: string; messageId: string } | null;
  versionRef: { current: number | undefined };
  apply: (p: Pending) => void;
  onConflict: (message: string) => void;
  onError: (message: string) => void;
  delay?: number;
};

const empty = (): Pending => ({ sections: new Map() });
const isEmpty = (p: Pending) => p.sections.size === 0 && p.title === undefined;
const merge = (a: Pending, b: Pending): Pending => {   // b wins
  const sections = new Map(a.sections);
  b.sections.forEach((v, k) => sections.set(k, { ...sections.get(k), ...v }));
  return { title: b.title ?? a.title, title_html: b.title_html ?? a.title_html, sections };
};
const KEEPALIVE_MAX = 60_000;
const MAX_RETRIES = 4;

export function useReportSync(opts: Opts) {
  const o = useLatest(opts);
  const pending = useRef<Pending>(empty());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const failures = useRef(0);
  const flushRef = useRef<(keepalive?: boolean) => Promise<void>>(() => Promise.resolve());
  const flush = useCallback((keepalive = false): Promise<void> => {
    clearTimeout(timer.current);
    const p = pending.current;
    if (isEmpty(p)) return chain.current;
    pending.current = empty();
    const { target, versionRef, apply } = o.current;
    apply(p);
    if (!target) return chain.current;
    const payload = {
      chat_id: target.chatId, message_id: target.messageId,
      ...(p.title !== undefined ? { title: p.title, title_html: p.title_html ?? "" } : {}),
      sections: [...p.sections.values()],
    };
    if (keepalive) {
      if (JSON.stringify(payload).length < KEEPALIVE_MAX)
        void api.reportPatchSections(payload, { keepalive: true }).catch(() => {});
      else pending.current = merge(p, pending.current);
      return chain.current;
    }
    chain.current = chain.current.then(async () => {
      try {
        const r = await api.reportPatchSections({ ...payload, base_version: versionRef.current });
        versionRef.current = r.version;
        failures.current = 0;
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) { pending.current = empty(); o.current.onConflict(e.message); return; }
        pending.current = merge(p, pending.current);
        if (++failures.current <= MAX_RETRIES) {
          timer.current = setTimeout(() => void flushRef.current(), 1500 * failures.current);
        } else {
          failures.current = 0;
          o.current.onError(e instanceof ApiError ? e.message : "Could not save your changes.");
        }
      }
    });
    return chain.current;
  }, []);
  
  useEffect(() => { flushRef.current = flush; }, [flush]);

  const schedule = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), o.current.delay ?? 600);
  }, [flush]);

  const queueSection = useCallback((p: SectionPatch) => {
    const sections = new Map(pending.current.sections);
    sections.set(p.section_id, { ...sections.get(p.section_id), ...p });
    pending.current = { ...pending.current, sections };
    schedule();
  }, [schedule]);

  const queueTitle = useCallback((title: string, title_html: string) => {
    pending.current = { ...pending.current, title, title_html };
    schedule();
  }, [schedule]);

  const discard = useCallback(() => { clearTimeout(timer.current); pending.current = empty(); }, []);

  useEffect(() => {
    const leave = () => void flush(true);
    const hide = () => { if (document.visibilityState === "hidden") leave(); };
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", hide);
      leave();
    };
  }, [flush]);

  return useMemo(() => ({ queueSection, queueTitle, flush, discard }), [queueSection, queueTitle, flush, discard]);
}
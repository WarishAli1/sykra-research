"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUp, Loader2, PanelRightClose, Sparkles } from "lucide-react";
import { diagramApi } from "@/lib/diagram-api";
import { applyGenerated, applyPatches } from "../core/layout";
import type { DiagramDocument, DiagramPage } from "../core/document";

type PageType = DiagramPage["diagramType"];
type Message = { id: string; role: "user" | "assistant"; text: string; error?: boolean };

const TYPES: Array<{ id: "auto" | PageType; label: string }> = [
  { id: "auto", label: "Type: auto" },
  { id: "flowchart", label: "Flowchart" },
  { id: "dfd", label: "DFD" },
  { id: "architecture", label: "Architecture" },
  { id: "usecase", label: "Use case" },
];
const MODES = [
  { id: "auto", label: "Mode: auto" },
  { id: "generate", label: "Create new" },
  { id: "edit", label: "Edit current" },
] as const;
const SUGGESTIONS = [
  "Use case diagram for an online library system",
  "Level 0 DFD for an e-commerce checkout",
  "Architecture of a CNN inference service with a bar chart of latency per stage",
];

function inferType(prompt: string, fallback: PageType): PageType {
  const q = prompt.toLowerCase();
  if (/use[\s-]?case/.test(q)) return "usecase";
  if (/\bdfd\b|data[\s-]?flow/.test(q)) return "dfd";
  if (/architecture|system design|infrastructure|deployment/.test(q)) return "architecture";
  if (/flow[\s-]?chart|workflow|algorithm/.test(q)) return "flowchart";
  return fallback;
}

const message = (role: Message["role"], text: string, error = false): Message => ({ id: crypto.randomUUID(), role, text, error });

export function DiagramAssistant({ sessionId, current, onApply, onClose }: { sessionId: string; current: DiagramDocument; onApply: (next: DiagramDocument) => void; onClose: () => void }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [type, setType] = useState<"auto" | PageType>("auto");
  const [mode, setMode] = useState<(typeof MODES)[number]["id"]>("auto");
  const [busy, setBusy] = useState(false);
  const latest = useRef(current);
  latest.current = current;
  const endRef = useRef<HTMLDivElement>(null);

  const page = current.pages.find((item) => item.id === current.activePageId) ?? current.pages[0];
  const editing = mode === "edit" || (mode === "auto" && page.nodes.length > 0);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, busy]);

  const send = async (raw: string) => {
    const instruction = raw.trim();
    if (instruction.length < 3 || busy) return;
    const snapshot = latest.current;
    setMessages((items) => [...items, message("user", instruction)]);
    setInput("");
    setBusy(true);
    try {
      if (editing) {
        const { reply, patches } = await diagramApi.edit(sessionId, snapshot, instruction);
        if (patches.length) onApply(applyPatches(latest.current, patches));
        setMessages((items) => [...items, message("assistant", reply)]);
      } else {
        const output = await diagramApi.generate(sessionId, type === "auto" ? inferType(instruction, page.diagramType) : type, instruction);
        onApply(applyGenerated(latest.current, output));
        setMessages((items) => [...items, message("assistant", output.reply)]);
      }
    } catch (error) {
      setMessages((items) => [...items, message("assistant", error instanceof Error ? error.message : "The assistant could not build that diagram.", true)]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-paper">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <span className="flex items-center gap-2 text-sm font-semibold text-ink"><Sparkles className="h-4 w-4 text-accent" />Diagram assistant</span>
        <button aria-label="Collapse chat" onClick={onClose}><PanelRightClose className="h-4 w-4 text-ink-soft" /></button>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-auto p-4">
        {messages.length === 0 && (
          <div className="space-y-2">
            <p className="text-xs text-ink-soft">Describe a system and it is drawn on the canvas. Every change can be undone.</p>
            {SUGGESTIONS.map((item) => (
              <button key={item} onClick={() => void send(item)} className="block w-full rounded-lg border border-line p-2 text-left text-xs text-ink hover:border-accent">{item}</button>
            ))}
          </div>
        )}
        {messages.map((item) => (
          <div key={item.id} className={item.role === "user" ? "ml-auto max-w-[85%] rounded-2xl bg-accent px-3 py-2 text-sm text-white" : `max-w-[92%] rounded-2xl px-3 py-2 text-sm ${item.error ? "bg-red-50 text-red-700" : "bg-paper-dim text-ink"}`}>
            {item.text}
          </div>
        ))}
        {busy && <p className="flex items-center gap-2 text-xs text-ink-soft"><Loader2 className="h-3.5 w-3.5 animate-spin" />Working…</p>}
        <div ref={endRef} />
      </div>
      <div className="space-y-2 border-t border-line p-3">
        <div className="flex gap-2">
          <select value={type} disabled={editing} onChange={(event) => setType(event.target.value as "auto" | PageType)} className="flex-1 rounded border border-line bg-paper px-1 py-1 text-xs text-ink-soft disabled:opacity-40">
            {TYPES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
          <select value={mode} onChange={(event) => setMode(event.target.value as (typeof MODES)[number]["id"])} className="flex-1 rounded border border-line bg-paper px-1 py-1 text-xs text-ink-soft">
            {MODES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </div>
        <p className="text-[11px] text-ink-soft">{editing ? "Will edit the current diagram" : "Will create a new diagram on this page"}</p>
        <div className="flex items-end gap-2 rounded-xl border border-line p-2">
          <textarea
            value={input}
            rows={2}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void send(input);
              }
            }}
            placeholder="Describe what to create or change…"
            className="min-h-0 flex-1 resize-none bg-transparent text-sm text-ink outline-none"
          />
          <button aria-label="Send" disabled={busy || input.trim().length < 3} onClick={() => void send(input)} className="rounded-full bg-accent p-1.5 text-white disabled:opacity-40"><ArrowUp className="h-4 w-4" /></button>
        </div>
      </div>
    </div>
  );
}
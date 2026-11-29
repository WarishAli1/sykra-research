"use client";

import {
  Background, ConnectionMode, Controls, Handle, MarkerType, NodeResizer, Position, ReactFlow, ReactFlowProvider, SelectionMode,
  useEdgesState, useNodesState, useReactFlow, useViewport,
  type Connection, type Edge, type Node, type NodeProps, type OnEdgesChange, type OnNodesChange,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import dynamic from "next/dynamic";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ChevronDown, ChevronRight, Copy, Download, FilePlus2, FolderOpen, Maximize2, Plus, Redo2, Save, Search, Trash2, Undo2, Workflow, X, ZoomIn, ZoomOut,
} from "lucide-react";
import { ConfirmDialog, PromptDialog } from "@/components/ConfirmDialog";
import { diagramApi, type SavedDiagram } from "@/lib/diagram-api";
import { createDiagramDocument, validateDiagramDocument, type DiagramDocument, type DiagramEdge, type DiagramNode, type DiagramPage } from "../core/document";
import { migrateDiagramDocument } from "../core/migrations";
import { exportImage, type ExportOptions } from "../core/export";
import { exportMermaid } from "../core/interoperability";
import { layoutPage } from "../core/layout";
import {
  DEFAULT_EDGE, DRAG_MIME, EDGE_KINDS, EdgeGlyph, SAMPLE_CHART, SHAPES, SHAPE_BY_ID, SHAPE_GROUPS, ShapeGlyph, shapeForNode,
  type ChartKind, type ChartPoint, type EdgeKind, type LabelPos,
} from "../core/shapes";
import { loadDiagramType } from "../registry/registry";
import type { DiagramIssue, DiagramTypeDefinition } from "../registry/definition";
import { DiagramAssistant } from "./DiagramAssistant";
import { useTheme } from "@/lib/theme";
import { useLatest } from "@/lib/useLatest";
const ChartBody = dynamic(() => import("../registry/types/chart").then((module) => module.ChartBody), { ssr: false });

type NodeData = {
  label: string;
  kind: DiagramNode["type"];
  shape: string;
  rotation?: number;
  labelPos?: LabelPos;
  fill?: string;
  locked?: boolean;
  chartType?: ChartKind;
  chartData?: ChartPoint[];
};
type EditorNode = Node<NodeData>;
type EdgeFlags = { dashed?: boolean; bidirectional?: boolean; plain?: boolean };
type PageType = DiagramPage["diagramType"];
type Tab = "canvas" | "history";
type SaveState = "saved" | "saving" | "error";
type NodeActions = { rename: (id: string, label: string) => void; rotate: (id: string, degrees: number, final: boolean) => void; settle: () => void };
type MenuEntry = "sep" | { label: string; run: () => void; icon?: ReactNode; hint?: string; disabled?: boolean };

const DASH = { strokeDasharray: "6 4" };
const ARROW = { type: MarkerType.ArrowClosed } as const;
const HANDLES = [[Position.Top, "top"], [Position.Right, "right"], [Position.Bottom, "bottom"], [Position.Left, "left"]] as const;
const PAGE_TYPES: Array<{ id: PageType; label: string }> = [
  { id: "flowchart", label: "Flowchart" },
  { id: "dfd", label: "DFD" },
  { id: "architecture", label: "Architecture" },
  { id: "usecase", label: "Use case" },
];

const NodeActionsContext = createContext<NodeActions>({ rename: () => undefined, rotate: () => undefined, settle: () => undefined });

const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : undefined);
const round = (value?: number) => (typeof value === "number" ? Math.round(value) : undefined);
const activePageOf = (doc: DiagramDocument) => doc.pages.find((item) => item.id === doc.activePageId) ?? doc.pages[0];
const sizeOf = (node: EditorNode) => ({ w: node.width ?? node.measured?.width ?? 0, h: node.height ?? node.measured?.height ?? 0 });

function download(source: Blob | string, name: string) {
  const url = typeof source === "string" ? source : URL.createObjectURL(source);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  if (typeof source !== "string") URL.revokeObjectURL(url);
}

function parsePoints(value: string): ChartPoint[] {
  return value.split("\n").flatMap((row) => {
    const cut = row.lastIndexOf(",");
    if (cut < 0) return [];
    const name = row.slice(0, cut).trim();
    const amount = Number(row.slice(cut + 1));
    return name && Number.isFinite(amount) ? [{ name, value: amount }] : [];
  });
}
const formatPoints = (points: ChartPoint[] = []) => points.map((point) => `${point.name}, ${point.value}`).join("\n");

function toFlowNodes(nodes: DiagramNode[]): EditorNode[] {
  return nodes.map((node) => {
    const data = (node.data ?? {}) as Record<string, unknown>;
    const def = shapeForNode(node);
    const locked = data.locked === true;
    return {
      id: node.id,
      type: "studio",
      position: node.position,
      width: num(data.width) ?? def.width,
      height: num(data.height) ?? def.height,
      zIndex: def.container ? -1 : undefined,
      draggable: !locked,
      deletable: !locked,
      data: {
        label: node.label,
        kind: node.type,
        shape: def.id,
        rotation: num(data.rotation),
        labelPos: data.labelPos as LabelPos | undefined,
        fill: typeof data.fill === "string" ? data.fill : undefined,
        locked,
        chartType: (data.chartType as ChartKind | undefined) ?? def.chart,
        chartData: Array.isArray(data.chartData) ? (data.chartData as ChartPoint[]) : undefined,
      },
    };
  });
}

function nodeRecord(node: Node): DiagramNode {
  const d = node.data as NodeData;
  const entries: Record<string, unknown> = {
    shape: d.shape,
    width: round(node.width ?? node.measured?.width),
    height: round(node.height ?? node.measured?.height),
    rotation: d.rotation || undefined,
    labelPos: d.labelPos,
    fill: d.fill,
    locked: d.locked || undefined,
    chartType: d.chartType,
    chartData: d.chartData,
  };
  return {
    id: node.id,
    type: d.kind,
    position: { x: Math.round(node.position.x), y: Math.round(node.position.y) },
    label: String(d.label ?? "Untitled").slice(0, 500),
    data: Object.fromEntries(Object.entries(entries).filter(([, value]) => value !== undefined)),
  };
}

function toFlowEdges(edges: DiagramEdge[]): Edge[] {
  return edges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    sourceHandle: edge.sourceHandle,
    targetHandle: edge.targetHandle,
    label: edge.label,
    type: edge.type ?? "smoothstep",
    style: edge.dashed ? DASH : undefined,
    markerEnd: edge.plain ? undefined : ARROW,
    markerStart: edge.bidirectional ? ARROW : undefined,
    data: { dashed: !!edge.dashed, bidirectional: !!edge.bidirectional, plain: !!edge.plain },
  }));
}

function edgeRecord(edge: Edge): DiagramEdge {
  const data = (edge.data ?? {}) as EdgeFlags;
  return {
    id: edge.id,
    source: edge.source,
    target: edge.target,
    ...(edge.sourceHandle ? { sourceHandle: edge.sourceHandle } : {}),
    ...(edge.targetHandle ? { targetHandle: edge.targetHandle } : {}),
    ...(typeof edge.label === "string" && edge.label ? { label: edge.label } : {}),
    ...(edge.type ? { type: edge.type } : {}),
    ...(data.dashed ? { dashed: true } : {}),
    ...(data.bidirectional ? { bidirectional: true } : {}),
    ...(data.plain ? { plain: true } : {}),
  };
}

function styleEdge(edge: Edge, kind: EdgeKind): Edge {
  return {
    ...edge,
    type: kind.type,
    style: kind.dashed ? DASH : undefined,
    markerEnd: kind.plain ? undefined : ARROW,
    markerStart: kind.bidirectional ? ARROW : undefined,
    label: kind.caption ?? edge.label,
    data: { dashed: !!kind.dashed, bidirectional: !!kind.bidirectional, plain: !!kind.plain },
  };
}

function kindOf(edge: Edge): EdgeKind {
  const data = (edge.data ?? {}) as EdgeFlags;
  return (
    EDGE_KINDS.find((kind) => kind.type === edge.type && !!kind.dashed === !!data.dashed && !!kind.bidirectional === !!data.bidirectional && !!kind.plain === !!data.plain) ??
    DEFAULT_EDGE
  );
}

function StudioNode({ id, data, selected }: NodeProps<EditorNode>) {
  const { rename, rotate, settle } = useContext(NodeActionsContext);
  const def = SHAPE_BY_ID[data.shape] ?? SHAPE_BY_ID.process;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(data.label);
  const frame = useRef<HTMLDivElement>(null);
  const locked = data.locked === true;
  const labelPos = data.labelPos ?? def.labelPos ?? "center";
  const placement = labelPos === "top" ? "items-start pt-1" : labelPos === "bottom" ? "items-end pb-1" : "items-center";

  const finish = (save: boolean) => {
    if (!editing) return;
    setEditing(false);
    const next = draft.trim();
    if (save && next && next !== data.label) rename(id, next);
    else setDraft(data.label);
  };

  const startRotate = (event: React.PointerEvent) => {
    event.stopPropagation();
    event.preventDefault();
    const rect = frame.current!.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let last = data.rotation ?? 0;
    const move = (e: PointerEvent) => {
      const angle = (((Math.atan2(e.clientY - cy, e.clientX - cx) * 180) / Math.PI + 90) + 360) % 360;
      last = Math.round(e.shiftKey ? Math.round(angle / 15) * 15 : angle);
      rotate(id, last, false);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      rotate(id, last, true);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <>
      <NodeResizer isVisible={selected && !locked} minWidth={40} minHeight={32} keepAspectRatio={def.fixedAspect} onResizeEnd={settle} />
      <div
        ref={frame}
        className="relative h-full w-full text-center text-sm text-ink"
        style={{ transform: `rotate(${data.rotation ?? 0}deg)` }}
        onDoubleClick={() => {
          if (locked) return;
          setDraft(data.label);
          setEditing(true);
        }}
      >
        {HANDLES.map(([position, side]) => (
          <Handle key={side} id={side} type="source" position={position} className="studio-handle" isConnectable={!locked} />
        ))}
        {def.chart ? (
          <ChartBody title={editing ? "" : data.label} kind={data.chartType ?? def.chart} data={data.chartData ?? []} />
        ) : (
          <svg
            viewBox={def.viewBox ?? "0 0 160 96"}
            preserveAspectRatio={def.fixedAspect ? "xMidYMid meet" : "none"}
            className={`studio-node-svg absolute inset-x-0 top-0 w-full ${def.labelOutside ? "bottom-7" : "bottom-0"}`}
            aria-hidden="true"
          >
            {def.draw({ fill: data.fill ?? "var(--indigo-tint)", stroke: "var(--indigo)", strokeWidth: 2 })}
          </svg>
        )}
        <div className={`absolute inset-0 z-10 flex ${placement} justify-center px-3`}>
          {editing ? (
            <input
              autoFocus
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onBlur={() => finish(true)}
              onKeyDown={(event) => {
                if (event.key === "Enter") finish(true);
                if (event.key === "Escape") finish(false);
              }}
              className="nodrag w-full rounded border border-line bg-paper px-1 text-center text-sm"
            />
          ) : (
            !def.chart && <span className="pointer-events-none select-none break-words">{data.label}</span>
          )}
        </div>
        {selected && !locked && <div className="nodrag nopan studio-rotate" onPointerDown={startRotate} />}
      </div>
    </>
  );
}
const nodeTypes = { studio: StudioNode };

function Menu({ label, entries }: { label: string; entries: MenuEntry[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative" onMouseLeave={() => setOpen(false)}>
      <button aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((value) => !value)} className="px-2 py-1 text-[13px] text-ink-soft hover:bg-paper-dim hover:text-ink">
        {label}
      </button>
      {open && (
        <div role="menu" className="absolute left-0 top-full z-50 min-w-52 rounded-lg border border-line bg-paper p-1 shadow-xl">
          {entries.map((entry, index) =>
            entry === "sep" ? (
              <div key={index} className="my-1 h-px bg-line" />
            ) : (
              <button
                key={entry.label}
                role="menuitem"
                disabled={entry.disabled}
                onClick={() => {
                  setOpen(false);
                  entry.run();
                }}
                className="flex w-full items-center gap-2 rounded px-2 py-2 text-left text-xs text-ink hover:bg-paper-dim disabled:opacity-40"
              >
                {entry.icon}
                {entry.label}
                {entry.hint && <span className="ml-auto text-ink-soft">{entry.hint}</span>}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}

function MenuButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button role="menuitem" onClick={onClick} className="flex w-full items-center gap-2 rounded px-2 py-2 text-left text-xs text-ink hover:bg-paper-dim">
      {children}
    </button>
  );
}

function Section({ title, children, defaultOpen = true }: { title: string; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section>
      <button onClick={() => setOpen((value) => !value)} className="flex h-8 w-full items-center gap-1 text-left text-[11px] font-semibold uppercase tracking-wide text-ink-soft">
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        {title}
      </button>
      {open && children}
    </section>
  );
}

function ToolbarButton({ label, onClick, disabled = false, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button title={label} aria-label={label} disabled={disabled} onClick={onClick} className="studio-tool disabled:cursor-not-allowed disabled:opacity-35">
      {children}
    </button>
  );
}

function HistoryGallery({ sessionId, onOpen }: { sessionId?: string; onOpen: (item: SavedDiagram) => void }) {
  const [items, setItems] = useState<SavedDiagram[]>([]);
  useEffect(() => {
    if (sessionId) void diagramApi.list(sessionId).then((result) => setItems(result.documents)).catch(() => setItems([]));
  }, [sessionId]);
  return (
    <div className="h-full overflow-auto bg-paper p-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => (
          <button key={item.id} onClick={() => onOpen(item)} className="rounded-lg border border-line bg-surface p-4 text-left hover:border-accent">
            <FolderOpen className="h-8 w-8 text-indigo" />
            <p className="mt-3 truncate text-sm font-semibold text-ink">{item.title}</p>
            <p className="mt-1 text-xs text-ink-soft">{item.document.pages.reduce((sum, entry) => sum + entry.nodes.length, 0)} shapes</p>
          </button>
        ))}
        {items.length === 0 && <p className="text-sm text-ink-soft">No saved diagrams yet.</p>}
      </div>
    </div>
  );
}

type StudioProps = {
  sessionId?: string;
  initialDocument?: DiagramDocument;
  onChange?: (document: DiagramDocument) => void;
  paletteOpen?: boolean;
  onTogglePalette?: () => void;
};

function DiagramStudioInner({ sessionId, initialDocument, onChange, paletteOpen: externalPalette, onTogglePalette }: StudioProps) {
  const [doc, setDoc] = useState<DiagramDocument>(() => initialDocument ?? createDiagramDocument("flowchart", "Untitled diagram"));
  const page = activePageOf(doc);
  const [nodes, setNodes, onNodesChange] = useNodesState<EditorNode>(toFlowNodes(page.nodes));
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(toFlowEdges(page.edges));
  const [selection, setSelection] = useState<{ nodes: string[]; edges: string[] }>({ nodes: [], edges: [] });
  const [localPalette, setLocalPalette] = useState(true);
  const [chatOpen, setChatOpen] = useState(true);
  const [formatOpen, setFormatOpen] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<Tab>("canvas");
  const [activeEdge, setActiveEdge] = useState(DEFAULT_EDGE.id);
  const [history, setHistory] = useState<DiagramDocument[]>([]);
  const [future, setFuture] = useState<DiagramDocument[]>([]);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [definition, setDefinition] = useState<DiagramTypeDefinition>();
  const [renameOpen, setRenameOpen] = useState(false);
  const [pageRenameOpen, setPageRenameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [pageMenuOpen, setPageMenuOpen] = useState(false);
  const [issuesOpen, setIssuesOpen] = useState(false);
  const [toast, setToast] = useState("");
  const { theme } = useTheme();
  const flow = useReactFlow();
  const { zoom } = useViewport();

  const paletteOpen = externalPalette ?? localPalette;
  const togglePalette = () => (onTogglePalette ? onTogglePalette() : setLocalPalette((value) => !value));
  const toggleChat = () => setChatOpen((value) => !value);

  const docRef = useLatest(doc);
  const revision = useRef(0);
  const savedIdRef = useRef<string | undefined>(undefined);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const clipboard = useRef<{ nodes: EditorNode[]; edges: Edge[] } | null>(null);
  const canvasRef = useRef<HTMLElement>(null);

  const touch = useCallback(() => {
    revision.current += 1;
    setSaveState(sessionId ? "saving" : "saved");
  }, [sessionId]);
  const [dirtyTick, setDirtyTick] = useState(0);
  const handledTick = useRef(0);
  const markDirty = useCallback(() => setDirtyTick((t) => t + 1), []);
  const persist = markDirty;
  const filteredGroups = useMemo(() => {
    const q = search.toLowerCase();
    return SHAPE_GROUPS.map((group) => ({ group, items: SHAPES.filter((item) => item.groups.includes(group) && item.label.toLowerCase().includes(q)) })).filter((entry) => entry.items.length > 0);
  }, [search]);
  const filteredEdges = useMemo(() => EDGE_KINDS.filter((kind) => kind.name.toLowerCase().includes(search.toLowerCase())), [search]);

  useEffect(() => {
    void loadDiagramType(page.diagramType).then(setDefinition).catch(() => setDefinition(undefined));
  }, [page.diagramType]);

  const issues = useMemo<DiagramIssue[]>(
    () => (definition ? definition.validateDocument(doc).filter((issue) => !doc.dismissedIssues.includes(issue.id)) : []),
    [definition, doc],
  );

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const show = useCallback(
    (next: DiagramDocument, fit = false) => {
      const target = activePageOf(next);
      setDoc(next);
      setNodes(toFlowNodes(target.nodes));
      setEdges(toFlowEdges(target.edges));
      setSelection({ nodes: [], edges: [] });
      if (fit) window.setTimeout(() => void flow.fitView({ padding: 0.2, duration: 250 }), 60);
    },
    [flow, setEdges, setNodes],
  );
  const showRef = useLatest(show);

  const replaceDocument = useCallback(
    (next: DiagramDocument, fit = true) => {
      setHistory((items) => [...items.slice(-19), docRef.current]);
      setFuture([]);
      show(next, fit);
      onChange?.(next);
      touch();
    },
    [onChange, show, touch],
  );

  useEffect(() => {
    if (!sessionId || initialDocument) return;
    let cancelled = false;
    void diagramApi
      .list(sessionId)
      .then((result) => {
        const latest = result.documents[0];
        if (!latest || cancelled) return;
        try {
          savedIdRef.current = latest.id;
          showRef.current(migrateDiagramDocument(latest.document), true);
        } catch {
          setToast("The saved diagram could not be opened");
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [initialDocument, sessionId]);

  useEffect(() => {
    if (saveState !== "saving" || !sessionId) return;
    const snapshot = doc;
    const stamp = revision.current;
    const timer = window.setTimeout(() => {
      saveQueue.current = saveQueue.current.then(async () => {
        try {
          const result = savedIdRef.current ? await diagramApi.update(savedIdRef.current, sessionId, snapshot) : await diagramApi.create(sessionId, snapshot);
          savedIdRef.current = result.id;
          if (revision.current === stamp) setSaveState("saved");
        } catch {
          setSaveState("error");
        }
      });
    }, 600);
    return () => window.clearTimeout(timer);
  }, [doc, saveState, sessionId]);

  const commit = useCallback(
    (nextNodes: Node[], nextEdges: Edge[]) => {
      try {
        const nextPage: DiagramPage = { ...page, nodes: nextNodes.map(nodeRecord), edges: nextEdges.map(edgeRecord) };
        if (JSON.stringify(nextPage) === JSON.stringify(page)) return;
        const next = validateDiagramDocument({ ...doc, pages: doc.pages.map((item) => (item.id === page.id ? nextPage : item)), updatedAt: new Date().toISOString() });
        setHistory((items) => [...items.slice(-19), doc]);
        setFuture([]);
        setDoc(next);
        onChange?.(next);
        touch();
      } catch {
        setToast("That change could not be recorded");
      }
    },
    [doc, onChange, page, touch],
  );

  useEffect(() => {
    if (handledTick.current === dirtyTick) return;
    handledTick.current = dirtyTick;
    commit(nodes, edges);
  }, [dirtyTick, nodes, edges, commit]);

  const handleNodesChange: OnNodesChange<EditorNode> = (changes) => {
    onNodesChange(changes);
    if (changes.some((change) => change.type === "remove" || (change.type === "position" && change.dragging === false))) markDirty();
  };
  const handleEdgesChange: OnEdgesChange<Edge> = (changes) => {
    onEdgesChange(changes);
    if (changes.some((change) => change.type !== "select")) markDirty();
  };

  const patchNode = useCallback(
    (id: string, patch: Partial<EditorNode> = {}, data: Partial<NodeData> = {}) => {
      setNodes((items) => items.map((node) => (node.id === id ? { ...node, ...patch, data: { ...node.data, ...data } } : node)));
    },
    [setNodes],
  );
  const patchEdge = (id: string, patch: Partial<Edge>) => {
    setEdges((items) => items.map((edge) => (edge.id === id ? { ...edge, ...patch } : edge)));
    markDirty();
  };

  const actions = useMemo<NodeActions>(
    () => ({
      rename: (id, label) => {
        patchNode(id, {}, { label });
        persist();
      },
      rotate: (id, rotation, final) => {
        patchNode(id, {}, { rotation });
        if (final) persist();
      },
      settle: persist,
    }),
    [patchNode, persist],
  );

  const viewportCenter = () => {
    const bounds = canvasRef.current?.getBoundingClientRect();
    return flow.screenToFlowPosition(bounds ? { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 } : { x: 400, y: 300 });
  };

  const addShape = (shapeId: string, at?: { x: number; y: number }) => {
    const def = SHAPE_BY_ID[shapeId];
    if (!def) return;
    const center = at ?? { x: viewportCenter().x + (nodes.length % 6) * 24, y: viewportCenter().y + (nodes.length % 6) * 24 };
    const node: EditorNode = {
      id: crypto.randomUUID(),
      type: "studio",
      position: { x: center.x - def.width / 2, y: center.y - def.height / 2 },
      width: def.width,
      height: def.height,
      zIndex: def.container ? -1 : undefined,
      selected: true,
      data: {
        kind: def.type,
        shape: def.id,
        label: def.initial ?? def.label,
        chartType: def.chart,
        chartData: def.chart ? SAMPLE_CHART : undefined,
      },
    };
    setNodes((items) => [...items.map((item) => (item.selected ? { ...item, selected: false } : item)), node]);
    persist();
    setToast(`${def.label} added`);
  };

  const chooseEdge = (id: string) => {
    const kind = EDGE_KINDS.find((item) => item.id === id);
    if (!kind) return;
    setActiveEdge(id);
    const selected = edges.find((edge) => edge.selected);
    if (selected) {
      setEdges((items) => items.map((edge) => (edge.id === selected.id ? styleEdge(edge, kind) : edge)));
      markDirty();
    }
  };

  const deleteSelected = () => {
    const doomedNodes = nodes.filter((node) => node.selected).map((node) => ({ id: node.id }));
    const doomedEdges = edges.filter((edge) => edge.selected).map((edge) => ({ id: edge.id }));
    if (doomedNodes.length || doomedEdges.length) void flow.deleteElements({ nodes: doomedNodes, edges: doomedEdges });
  };

  const copySelection = () => {
    const picked = nodes.filter((node) => node.selected);
    if (!picked.length) return false;
    const ids = new Set(picked.map((node) => node.id));
    clipboard.current = { nodes: picked, edges: edges.filter((edge) => ids.has(edge.source) && ids.has(edge.target)) };
    return true;
  };
  const paste = () => {
    const clip = clipboard.current;
    if (!clip) return;
    const map = new Map(clip.nodes.map((node) => [node.id, crypto.randomUUID()]));
    const fresh = clip.nodes.map((node) => ({ ...node, id: map.get(node.id)!, selected: true, position: { x: node.position.x + 32, y: node.position.y + 32 } }));
    const freshEdges = clip.edges.map((edge) => ({ ...edge, id: crypto.randomUUID(), source: map.get(edge.source)!, target: map.get(edge.target)!, selected: false }));
    clipboard.current = { nodes: fresh.map((node) => ({ ...node, selected: false })), edges: freshEdges };
    setNodes((items) => [...items.map((item) => (item.selected ? { ...item, selected: false } : item)), ...fresh]);
    setEdges((items) => [...items, ...freshEdges]);
    persist();
  };
  const duplicateSelected = () => {
    if (copySelection()) paste();
  };
  const cutSelection = () => {
    if (copySelection()) deleteSelected();
  };
  const selectAll = () => setNodes((items) => items.map((node) => ({ ...node, selected: true })));

  const alignSelected = (mode: "left" | "center" | "right" | "top" | "middle" | "bottom") => {
    const picked = nodes.filter((node) => node.selected && !node.data.locked);
    if (picked.length < 2) return setToast("Select two or more shapes");
    const L = Math.min(...picked.map((node) => node.position.x));
    const R = Math.max(...picked.map((node) => node.position.x + sizeOf(node).w));
    const T = Math.min(...picked.map((node) => node.position.y));
    const B = Math.max(...picked.map((node) => node.position.y + sizeOf(node).h));
    const target = (node: EditorNode) => {
      const { w, h } = sizeOf(node);
      switch (mode) {
        case "left": return { x: L, y: node.position.y };
        case "right": return { x: R - w, y: node.position.y };
        case "center": return { x: (L + R) / 2 - w / 2, y: node.position.y };
        case "top": return { x: node.position.x, y: T };
        case "bottom": return { x: node.position.x, y: B - h };
        default: return { x: node.position.x, y: (T + B) / 2 - h / 2 };
      }
    };
    const ids = new Set(picked.map((node) => node.id));
    setNodes((items) => items.map((node) => (ids.has(node.id) ? { ...node, position: target(node) } : node)));
    persist();
  };

  const distributeSelected = (axis: "x" | "y") => {
    const picked = nodes.filter((node) => node.selected && !node.data.locked);
    if (picked.length < 3) return setToast("Select three or more shapes");
    const size = (node: EditorNode) => (axis === "x" ? sizeOf(node).w : sizeOf(node).h);
    const sorted = [...picked].sort((a, b) => a.position[axis] - b.position[axis]);
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const span = last.position[axis] + size(last) - first.position[axis];
    const gap = (span - sorted.reduce((sum, node) => sum + size(node), 0)) / (sorted.length - 1);
    const targets = new Map<string, number>();
    let cursor = first.position[axis];
    for (const node of sorted) {
      targets.set(node.id, cursor);
      cursor += size(node) + gap;
    }
    setNodes((items) => items.map((node) => (targets.has(node.id) ? { ...node, position: { ...node.position, [axis]: targets.get(node.id)! } } : node)));
    persist();
  };

  const reorder = (front: boolean) => {
    const picked = nodes.filter((node) => node.selected);
    if (!picked.length) return;
    const rest = nodes.filter((node) => !node.selected);
    setNodes(front ? [...rest, ...picked] : [...picked, ...rest]);
    persist();
  };

  const toggleLock = () => {
    const picked = nodes.filter((node) => node.selected);
    if (!picked.length) return;
    const lock = picked.some((node) => !node.data.locked);
    setNodes((items) => items.map((node) => (node.selected ? { ...node, draggable: !lock, deletable: !lock, data: { ...node.data, locked: lock } } : node)));
    persist();
  };

  const autoLayout = () => {
    try {
      const laid = layoutPage({ ...page, nodes: nodes.map(nodeRecord), edges: edges.map(edgeRecord) });
      replaceDocument(validateDiagramDocument({ ...doc, pages: doc.pages.map((item) => (item.id === page.id ? laid : item)), updatedAt: new Date().toISOString() }));
    } catch {
      setToast("Auto layout failed");
    }
  };

  const undo = () => {
    const previous = history.at(-1);
    if (!previous) return;
    setFuture((items) => [...items, doc]);
    setHistory((items) => items.slice(0, -1));
    show(previous);
    touch();
  };
  const redo = () => {
    const next = future.at(-1);
    if (!next) return;
    setHistory((items) => [...items, doc]);
    setFuture((items) => items.slice(0, -1));
    show(next);
    touch();
  };

  const newDiagram = () => {
    savedIdRef.current = undefined;
    setHistory([]);
    setFuture([]);
    show(createDiagramDocument("flowchart", "Untitled diagram"));
    setTab("canvas");
    touch();
  };

  const openHistory = (item: SavedDiagram) => {
    try {
      const parsed = migrateDiagramDocument(item.document);
      savedIdRef.current = item.id;
      setHistory([]);
      setFuture([]);
      show(parsed, true);
      setTab("canvas");
    } catch {
      setToast("This saved diagram could not be opened");
    }
  };

  const switchPage = (id: string) => {
    if (id === page.id) return;
    show({ ...doc, activePageId: id }, true);
    touch();
  };
  const addPage = () => {
    const created: DiagramPage = { id: crypto.randomUUID(), name: `Page ${doc.pages.length + 1}`, diagramType: page.diagramType, nodes: [], edges: [] };
    show(validateDiagramDocument({ ...doc, pages: [...doc.pages, created], activePageId: created.id }));
    touch();
  };
  const duplicatePage = () => {
    const copy: DiagramPage = { ...page, id: crypto.randomUUID(), name: `${page.name} copy`, nodes: nodes.map(nodeRecord), edges: edges.map(edgeRecord) };
    show(validateDiagramDocument({ ...doc, pages: [...doc.pages, copy], activePageId: copy.id }), true);
    touch();
  };
  const deletePage = () => {
    if (doc.pages.length < 2) return setToast("A diagram needs at least one page");
    const remaining = doc.pages.filter((item) => item.id !== page.id);
    show(validateDiagramDocument({ ...doc, pages: remaining, activePageId: remaining[0].id }), true);
    touch();
  };
  const renamePage = (name: string) => {
    setDoc({ ...doc, pages: doc.pages.map((item) => (item.id === page.id ? { ...item, name } : item)) });
    touch();
  };
  const setPageType = (diagramType: PageType) => {
    setDoc({ ...doc, pages: doc.pages.map((item) => (item.id === page.id ? { ...item, diagramType } : item)) });
    touch();
  };

  const exportCurrent = (kind: "svg" | "png" | "json" | "mmd") => {
    if (kind === "mmd") {
      void navigator.clipboard.writeText(exportMermaid(doc));
      return setToast("Mermaid copied");
    }
    if (kind === "json") return download(new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" }), `${doc.title}.json`);
    const options: ExportOptions = { background: theme, scale: 2 };
    exportImage(kind, nodes, options)
      .then((url) => {
        download(url, `${doc.title}.${kind}`);
        setToast(`Exported ${kind.toUpperCase()}`);
      })
      .catch(() => setToast("Nothing to export yet"));
  };

  const onSelectionChange = useCallback(({ nodes: pickedNodes, edges: pickedEdges }: { nodes: Node[]; edges: Edge[] }) => {
    const next = { nodes: pickedNodes.map((item) => item.id), edges: pickedEdges.map((item) => item.id) };
    setSelection((previous) => (previous.nodes.join() === next.nodes.join() && previous.edges.join() === next.edges.join() ? previous : next));
    if (next.nodes.length + next.edges.length > 0) setFormatOpen(true);
  }, []);

  const keys = useLatest({ undo, redo, touch, duplicateSelected, selectAll, copySelection, cutSelection, paste });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || (target instanceof HTMLElement && target.isContentEditable)) return;
      const command = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      const k = keys.current;
      if (command) {
        if (key === "z") { event.preventDefault(); if (event.shiftKey) k.redo(); else k.undo(); }
        else if (key === "y") { event.preventDefault(); k.redo(); }
        else if (key === "s") { event.preventDefault(); k.touch(); }
        else if (key === "d") { event.preventDefault(); k.duplicateSelected(); }
        else if (key === "a") { event.preventDefault(); k.selectAll(); }
        else if (key === "c" && !window.getSelection()?.toString()) { if (k.copySelection()) event.preventDefault(); }
        else if (key === "x" && !window.getSelection()?.toString()) { event.preventDefault(); k.cutSelection(); }
        else if (key === "v") { event.preventDefault(); k.paste(); }
        return;
      }
      if (event.key === "+") { event.preventDefault(); void flow.zoomIn(); }
      else if (event.key === "-") { event.preventDefault(); void flow.zoomOut(); }
      else if (event.key === "0") { event.preventDefault(); void flow.setViewport({ x: 0, y: 0, zoom: 1 }); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [flow]);

  const selectedNode = selection.nodes.length === 1 ? nodes.find((node) => node.id === selection.nodes[0]) : undefined;
  const selectedEdge = !selectedNode && selection.edges.length === 1 ? edges.find((edge) => edge.id === selection.edges[0]) : undefined;
  const field = "mt-1 w-full rounded border border-line bg-paper px-2 py-1 text-xs text-ink";
  const settleProps = { onBlur: persist, onPointerUp: persist, onKeyUp: persist };

  const formatPanel = () => {
    if (selectedNode) {
      const node = selectedNode;
      const def = SHAPE_BY_ID[node.data.shape] ?? SHAPE_BY_ID.process;
      return (
        <div className="space-y-3 p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-ink-soft">Format</span>
            <button aria-label="Close format panel" onClick={() => setFormatOpen(false)}><X className="h-4 w-4" /></button>
          </div>
          <label className="block text-xs text-ink-soft">
            Label
            <input
              key={`${node.id}-${node.data.label}`}
              className={field}
              defaultValue={node.data.label}
              onBlur={(event) => {
                patchNode(node.id, {}, { label: event.target.value.trim() || node.data.label });
                persist();
              }}
              onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
            />
          </label>
          {!def.chart && (
            <label className="block text-xs text-ink-soft">
              Label position
              <select className={field} value={node.data.labelPos ?? def.labelPos ?? "center"} onChange={(event) => { patchNode(node.id, {}, { labelPos: event.target.value as LabelPos }); persist(); }}>
                <option value="top">Top</option>
                <option value="center">Center</option>
                <option value="bottom">Bottom</option>
              </select>
            </label>
          )}
          {!def.chart && (
            <label className="block text-xs text-ink-soft">
              Fill
              <input type="color" className={field} value={node.data.fill ?? "#e6eeed"} onChange={(event) => patchNode(node.id, {}, { fill: event.target.value })} {...settleProps} />
            </label>
          )}
          <label className="block text-xs text-ink-soft">
            Rotation ({node.data.rotation ?? 0}°)
            <input type="range" min={0} max={359} className="mt-1 w-full" value={node.data.rotation ?? 0} onChange={(event) => patchNode(node.id, {}, { rotation: Number(event.target.value) })} {...settleProps} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-xs text-ink-soft">
              Width
              <input type="number" min={40} className={field} value={Math.round(sizeOf(node).w)} onChange={(event) => patchNode(node.id, { width: Math.max(40, Number(event.target.value)) })} {...settleProps} />
            </label>
            <label className="block text-xs text-ink-soft">
              Height
              <input type="number" min={32} className={field} value={Math.round(sizeOf(node).h)} onChange={(event) => patchNode(node.id, { height: Math.max(32, Number(event.target.value)) })} {...settleProps} />
            </label>
          </div>
          {def.chart && (
            <>
              <label className="block text-xs text-ink-soft">
                Chart type
                <select className={field} value={node.data.chartType ?? def.chart} onChange={(event) => { patchNode(node.id, {}, { chartType: event.target.value as ChartKind }); persist(); }}>
                  <option value="bar">Bar</option>
                  <option value="line">Line</option>
                  <option value="pie">Pie</option>
                  <option value="scatter">Scatter</option>
                </select>
              </label>
              <label className="block text-xs text-ink-soft">
                Data (one “name, value” per line)
                <textarea
                  key={node.id}
                  rows={6}
                  className={`${field} font-mono`}
                  defaultValue={formatPoints(node.data.chartData)}
                  onBlur={(event) => {
                    patchNode(node.id, {}, { chartData: parsePoints(event.target.value) });
                    persist();
                  }}
                />
              </label>
            </>
          )}
          <label className="flex items-center gap-2 text-xs text-ink-soft">
            <input type="checkbox" checked={!!node.data.locked} onChange={toggleLock} />
            Lock position
          </label>
        </div>
      );
    }
    if (selectedEdge) {
      const edge = selectedEdge;
      return (
        <div className="space-y-3 p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-ink-soft">Connector</span>
            <button aria-label="Close format panel" onClick={() => setFormatOpen(false)}><X className="h-4 w-4" /></button>
          </div>
          <label className="block text-xs text-ink-soft">
            Label
            <input
              key={`${edge.id}-${String(edge.label ?? "")}`}
              className={field}
              defaultValue={typeof edge.label === "string" ? edge.label : ""}
              onBlur={(event) => patchEdge(edge.id, { label: event.target.value })}
              onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
            />
          </label>
          <label className="block text-xs text-ink-soft">
            Style
            <select className={field} value={kindOf(edge).id} onChange={(event) => chooseEdge(event.target.value)}>
              {EDGE_KINDS.map((kind) => <option key={kind.id} value={kind.id}>{kind.name}</option>)}
            </select>
          </label>
        </div>
      );
    }
    return null;
  };

  const panelContent = formatOpen ? formatPanel() : null;

  const none = !selection.nodes.length;
  const fileMenu: MenuEntry[] = [
    { label: "New diagram", icon: <FilePlus2 className="h-4 w-4" />, run: newDiagram },
    { label: "Open from History", icon: <FolderOpen className="h-4 w-4" />, run: () => setTab("history") },
    { label: "Save", icon: <Save className="h-4 w-4" />, hint: "⌘S", run: touch },
    { label: "Rename…", run: () => setRenameOpen(true) },
    "sep",
    { label: "Export as PNG", run: () => exportCurrent("png") },
    { label: "Export as SVG", run: () => exportCurrent("svg") },
    { label: "Export as JSON", run: () => exportCurrent("json") },
    { label: "Export as Mermaid", run: () => exportCurrent("mmd") },
    "sep",
    { label: "Delete", icon: <Trash2 className="h-4 w-4" />, run: () => setDeleteOpen(true) },
  ];
  const editMenu: MenuEntry[] = [
    { label: "Undo", icon: <Undo2 className="h-4 w-4" />, hint: "⌘Z", disabled: !history.length, run: undo },
    { label: "Redo", icon: <Redo2 className="h-4 w-4" />, hint: "⇧⌘Z", disabled: !future.length, run: redo },
    "sep",
    { label: "Cut", hint: "⌘X", disabled: none, run: cutSelection },
    { label: "Copy", hint: "⌘C", disabled: none, run: () => void copySelection() },
    { label: "Paste", hint: "⌘V", run: paste },
    { label: "Duplicate", hint: "⌘D", disabled: none, run: duplicateSelected },
    { label: "Delete", hint: "⌫", run: deleteSelected },
    { label: "Select all", hint: "⌘A", run: selectAll },
  ];
  const viewMenu: MenuEntry[] = [
    { label: "Zoom in", run: () => void flow.zoomIn() },
    { label: "Zoom out", run: () => void flow.zoomOut() },
    { label: "Fit view", run: () => void flow.fitView({ padding: 0.2 }) },
    { label: "Reset zoom", run: () => void flow.setViewport({ x: 0, y: 0, zoom: 1 }) },
    "sep",
    { label: showGrid ? "Hide grid" : "Show grid", run: () => setShowGrid((value) => !value) },
    { label: "Toggle palette", run: togglePalette },
    { label: "Toggle format panel", run: () => setFormatOpen((value) => !value) },
    { label: "Toggle chat", run: toggleChat },
  ];
  const arrangeMenu: MenuEntry[] = [
    { label: "Bring to front", disabled: none, run: () => reorder(true) },
    { label: "Send to back", disabled: none, run: () => reorder(false) },
    "sep",
    { label: "Align left", run: () => alignSelected("left") },
    { label: "Align center", run: () => alignSelected("center") },
    { label: "Align right", run: () => alignSelected("right") },
    { label: "Align top", run: () => alignSelected("top") },
    { label: "Align middle", run: () => alignSelected("middle") },
    { label: "Align bottom", run: () => alignSelected("bottom") },
    "sep",
    { label: "Distribute horizontally", run: () => distributeSelected("x") },
    { label: "Distribute vertically", run: () => distributeSelected("y") },
    "sep",
    { label: "Lock / unlock", disabled: none, run: toggleLock },
  ];
  const extrasMenu: MenuEntry[] = [
    { label: "Auto layout", run: autoLayout },
    { label: "Show issues", run: () => setIssuesOpen(true) },
  ];
  const helpMenu: MenuEntry[] = [
    { label: "Keyboard shortcuts", run: () => setToast("⌘Z undo · ⌘D duplicate · ⌘C/X/V clipboard · ⌘A select all · ⌫ delete · double-click to rename") },
  ];

  const saveLabel = saveState === "saving" ? "Saving…" : saveState === "error" ? "Save failed — retry" : "Saved";

  return (
    <div className="studio-root">
      <header className="studio-header">
        <div className="studio-header-row">
          <div className="flex items-center gap-2">
            <Workflow className="h-5 w-5 text-accent" />
            <span className="text-base font-semibold text-ink">Diagram Studio</span>
          </div>
          <div className="flex items-center gap-1">
            <button onClick={() => setTab("canvas")} className={`studio-tab ${tab === "canvas" ? "active" : ""}`}>Canvas</button>
            <button onClick={newDiagram} className="studio-tab">New</button>
            <button onClick={() => setTab("history")} className={`studio-tab ${tab === "history" ? "active" : ""}`}>History</button>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <button onClick={saveState === "error" ? touch : undefined} className={`text-xs ${saveState === "error" ? "text-red-600 underline" : "text-ink-soft"}`}>{saveLabel}</button>
            <button onClick={() => exportCurrent("png")} className="studio-action"><Download className="h-4 w-4" />Export</button>
          </div>
        </div>
        <div className="studio-menu-row">
          <Menu label="File" entries={fileMenu} />
          <Menu label="Edit" entries={editMenu} />
          <Menu label="View" entries={viewMenu} />
          <Menu label="Arrange" entries={arrangeMenu} />
          <Menu label="Extras" entries={extrasMenu} />
          <Menu label="Help" entries={helpMenu} />
        </div>
      </header>

      {tab === "history" ? (
        <HistoryGallery sessionId={sessionId} onOpen={openHistory} />
      ) : (
        <>
          <div className="studio-toolbar">
            <div className="studio-group">
              <ToolbarButton label="Undo" onClick={undo} disabled={!history.length}><Undo2 /></ToolbarButton>
              <ToolbarButton label="Redo" onClick={redo} disabled={!future.length}><Redo2 /></ToolbarButton>
            </div>
            <div className="studio-group">
              <ToolbarButton label="Delete" onClick={deleteSelected} disabled={!selection.nodes.length && !selection.edges.length}><Trash2 /></ToolbarButton>
              <ToolbarButton label="Duplicate" onClick={duplicateSelected} disabled={none}><Copy /></ToolbarButton>
            </div>
            <div className="studio-group">
              <ToolbarButton label="Zoom out" onClick={() => void flow.zoomOut()}><ZoomOut /></ToolbarButton>
              <span className="studio-zoom">{Math.round(zoom * 100)}%</span>
              <ToolbarButton label="Zoom in" onClick={() => void flow.zoomIn()}><ZoomIn /></ToolbarButton>
            </div>
            <ToolbarButton label="Fit view" onClick={() => void flow.fitView({ padding: 0.2 })}><Maximize2 /></ToolbarButton>
            <button onClick={toggleChat} className="ml-auto studio-action">{chatOpen ? "Collapse chat" : "Open chat"}</button>
          </div>

          <div className="studio-body">
            <aside className={`studio-palette ${paletteOpen ? "open" : "closed"}`}>
              <div className="studio-search">
                <Search className="h-4 w-4" />
                <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search shapes" />
                {search && <button aria-label="Clear shape search" onClick={() => setSearch("")}><X className="h-3.5 w-3.5" /></button>}
              </div>
              {filteredGroups.map(({ group, items }) => (
                <Section key={group} title={group}>
                  <div className="studio-shape-grid">
                    {items.map((item) => (
                      <button
                        key={item.id}
                        title={item.label}
                        draggable
                        onDragStart={(event) => event.dataTransfer.setData(DRAG_MIME, item.id)}
                        onClick={() => addShape(item.id)}
                        className="studio-shape-tile"
                      >
                        <ShapeGlyph shape={item} />
                        <span className="sr-only">{item.label}</span>
                      </button>
                    ))}
                  </div>
                </Section>
              ))}
              {filteredEdges.length > 0 && (
                <Section title="Connectors">
                  <div className="studio-shape-grid">
                    {filteredEdges.map((kind) => (
                      <button key={kind.id} title={kind.name} onClick={() => chooseEdge(kind.id)} className={`studio-shape-tile ${activeEdge === kind.id ? "active" : ""}`}>
                        <EdgeGlyph kind={kind} />
                        <span className="sr-only">{kind.name}</span>
                      </button>
                    ))}
                  </div>
                </Section>
              )}
              {filteredGroups.length === 0 && filteredEdges.length === 0 && <p className="p-3 text-xs text-ink-soft">No shapes match</p>}
            </aside>

            <main
              ref={canvasRef}
              className="studio-canvas"
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                const id = event.dataTransfer.getData(DRAG_MIME);
                if (!SHAPE_BY_ID[id]) return;
                addShape(id, flow.screenToFlowPosition({ x: event.clientX, y: event.clientY }));
              }}
            >
              <NodeActionsContext.Provider value={actions}>
                <ReactFlow
                  nodes={nodes}
                  edges={edges}
                  nodeTypes={nodeTypes}
                  colorMode={theme}
                  connectionMode={ConnectionMode.Loose}
                  selectionOnDrag
                  panOnDrag={[1, 2]}
                  selectionMode={SelectionMode.Partial}
                  multiSelectionKeyCode={["Meta", "Shift"]}
                  deleteKeyCode={["Backspace", "Delete"]}
                  snapToGrid
                  snapGrid={[10, 10]}
                  minZoom={0.2}
                  maxZoom={3}
                  isValidConnection={(connection) => connection.source !== connection.target}
                  onNodesChange={handleNodesChange}
                  onEdgesChange={handleEdgesChange}
                  onConnect={(connection: Connection) => {
                    const kind = EDGE_KINDS.find((item) => item.id === activeEdge) ?? DEFAULT_EDGE;
                    setEdges((items) => [...items, styleEdge({ ...connection, id: crypto.randomUUID() } as Edge, kind)]);
                    markDirty();
                  }}
                  onSelectionChange={onSelectionChange}
                  fitView
                >
                  {showGrid && <Background gap={20} size={1} />}
                  <Controls position="bottom-left" />
                </ReactFlow>
              </NodeActionsContext.Provider>
              <span className="react-flow-attribution">React Flow</span>
            </main>

            <aside className={`studio-format ${panelContent ? "open" : ""}`}>{panelContent}</aside>

            {chatOpen && sessionId && (
              <aside className="studio-assistant">
                <DiagramAssistant sessionId={sessionId} current={doc} onApply={replaceDocument} onClose={toggleChat} />
              </aside>
            )}
          </div>
        </>
      )}

      <footer className="studio-footer">
        <div className="relative flex items-center gap-1">
          {doc.pages.map((item) => (
            <button key={item.id} onClick={() => switchPage(item.id)} onDoubleClick={() => setPageRenameOpen(true)} className={`studio-page-tab ${item.id === page.id ? "active" : ""}`}>
              {item.name}
            </button>
          ))}
          <button aria-label="Page options" onClick={() => setPageMenuOpen((value) => !value)} className="studio-tool"><ChevronDown className="h-3 w-3" /></button>
          {pageMenuOpen && (
            <div role="menu" className="absolute bottom-full left-0 z-30 mb-1 w-40 rounded border border-line bg-paper p-1 shadow-xl" onMouseLeave={() => setPageMenuOpen(false)}>
              <MenuButton onClick={() => { setPageMenuOpen(false); setPageRenameOpen(true); }}>Rename</MenuButton>
              <MenuButton onClick={() => { setPageMenuOpen(false); duplicatePage(); }}>Duplicate</MenuButton>
              <MenuButton onClick={() => { setPageMenuOpen(false); deletePage(); }}>Delete</MenuButton>
            </div>
          )}
          <button aria-label="Add page" onClick={addPage} className="studio-tool"><Plus className="h-4 w-4" /></button>
          <select value={page.diagramType} onChange={(event) => setPageType(event.target.value as PageType)} className="ml-3 rounded border border-line bg-paper px-1 text-xs text-ink-soft">
            {PAGE_TYPES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </div>
        <div className="relative ml-auto">
          <button onClick={() => setIssuesOpen((value) => !value)} className="text-xs text-ink-soft">
            {issues.length} {issues.length === 1 ? "issue" : "issues"}
          </button>
          {issuesOpen && (
            <div className="absolute bottom-full right-0 z-30 mb-1 max-h-60 w-72 overflow-auto rounded border border-line bg-paper p-1 shadow-xl" onMouseLeave={() => setIssuesOpen(false)}>
              {issues.length === 0 && <p className="p-2 text-xs text-ink-soft">No issues found.</p>}
              {issues.map((issue) => (
                <button
                  key={issue.id}
                  onClick={() => {
                    setNodes((items) => items.map((node) => ({ ...node, selected: issue.targetIds.includes(node.id) })));
                    setIssuesOpen(false);
                  }}
                  className="block w-full rounded p-2 text-left text-xs text-ink hover:bg-paper-dim"
                >
                  {issue.message}
                </button>
              ))}
            </div>
          )}
        </div>
      </footer>

      {toast && <button onClick={() => setToast("")} className="studio-toast">{toast}</button>}
      <PromptDialog open={renameOpen} title="Rename diagram" label="Diagram name" initialValue={doc.title} onCancel={() => setRenameOpen(false)} onSubmit={(name) => { setDoc({ ...doc, title: name }); setRenameOpen(false); touch(); }} />
      <PromptDialog open={pageRenameOpen} title="Rename page" label="Page name" initialValue={page.name} onCancel={() => setPageRenameOpen(false)} onSubmit={(name) => { renamePage(name); setPageRenameOpen(false); }} />
      <ConfirmDialog open={deleteOpen} title="Delete diagram?" body="This clears the current diagram." onCancel={() => setDeleteOpen(false)} onConfirm={async () => { newDiagram(); setDeleteOpen(false); }} />
    </div>
  );
}

export function DiagramStudio(props: StudioProps) {
  return (
    <ReactFlowProvider>
      <DiagramStudioInner {...props} />
    </ReactFlowProvider>
  );
}
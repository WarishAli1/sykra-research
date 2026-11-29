import type { ReactNode } from "react";
import type { DiagramNode } from "./document";

export type ChartKind = "bar" | "line" | "pie" | "scatter";
export type ChartPoint = { name: string; value: number; x?: number };
export type LabelPos = "top" | "center" | "bottom";
export type Paint = { fill: string; fillOpacity?: number; stroke: string; strokeWidth: number };
export type ShapeDef = {
  id: string;
  label: string;
  groups: string[];
  type: DiagramNode["type"];
  width: number;
  height: number;
  initial?: string;
  viewBox?: string;
  labelPos?: LabelPos;
  labelOutside?: boolean;
  fixedAspect?: boolean;
  container?: boolean;
  chart?: ChartKind;
  draw: (paint: Paint) => ReactNode;
  icon?: (paint: Paint) => ReactNode;
};
export type EdgeKind = {
  id: string;
  name: string;
  type: "straight" | "smoothstep" | "default";
  dashed?: boolean;
  bidirectional?: boolean;
  plain?: boolean;
  caption?: string;
};

export const DRAG_MIME = "application/x-sykra-shape";
export const SAMPLE_CHART: ChartPoint[] = [
  { name: "A", value: 30 },
  { name: "B", value: 55 },
  { name: "C", value: 20 },
];

const body = (p: Paint) => ({ fill: p.fill, fillOpacity: p.fillOpacity, stroke: p.stroke, strokeWidth: p.strokeWidth });
const line = (p: Paint) => ({ fill: "none", stroke: p.stroke, strokeWidth: p.strokeWidth });
const box = (p: Paint, rx = 3) => <rect x="2" y="2" width="156" height="92" rx={rx} {...body(p)} />;
const dashedBox = (p: Paint) => (
  <rect x="2" y="2" width="156" height="92" rx="6" fill="transparent" stroke={p.stroke} strokeWidth={p.strokeWidth} strokeDasharray="8 6" />
);
const hexagon = (p: Paint) => <polygon points="40,2 120,2 158,48 120,94 40,94 2,48" {...body(p)} />;
const diamond = (p: Paint) => <polygon points="80,2 158,48 80,94 2,48" {...body(p)} />;
const cylinder = (p: Paint) => (
  <>
    <path d="M2 16V80c0 8 35 14 78 14s78-6 78-14V16Z" {...body(p)} />
    <ellipse cx="80" cy="16" rx="78" ry="14" {...body(p)} />
  </>
);
const cloud = (p: Paint) => <path d="M35 78h92a24 24 0 0 0 4-47 38 38 0 0 0-72-4 28 28 0 0 0-24 51Z" {...body(p)} />;
const stick = (p: Paint) => (
  <>
    <circle cx="32" cy="14" r="11" {...body(p)} />
    <path d="M32 25V58M8 38H56M32 58L12 90M32 58L52 90" {...line(p)} />
  </>
);

const shape = (
  id: string,
  label: string,
  groups: string[],
  type: DiagramNode["type"],
  width: number,
  height: number,
  draw: ShapeDef["draw"],
  extra: Partial<ShapeDef> = {},
): ShapeDef => ({ id, label, groups, type, width, height, draw, ...extra });

const chartShape = (kind: ChartKind, label: string, icon: ShapeDef["icon"]) =>
  shape(`chart-${kind}`, label, ["Charts"], "chart", 320, 200, () => null, { chart: kind, labelPos: "top", icon });

export const SHAPES: ShapeDef[] = [
  shape("rectangle", "Rectangle", ["General"], "process", 160, 96, (p) => box(p)),
  shape("rounded", "Rounded rectangle", ["General"], "process", 160, 96, (p) => box(p, 18)),
  shape("ellipse", "Ellipse", ["General"], "process", 160, 96, (p) => <ellipse cx="80" cy="48" rx="78" ry="46" {...body(p)} />),
  shape("diamond", "Diamond", ["General"], "decision", 170, 110, diamond),
  shape("triangle", "Triangle", ["General"], "process", 150, 110, (p) => <polygon points="80,2 158,94 2,94" {...body(p)} />, { labelPos: "bottom" }),
  shape("hexagon", "Hexagon", ["General"], "process", 160, 96, hexagon),
  shape("cylinder", "Cylinder", ["General"], "process", 140, 110, cylinder),
  shape("cloud", "Cloud", ["General", "Architecture"], "service", 170, 100, cloud),
  shape("text", "Text", ["General"], "note", 140, 40, () => <rect x="2" y="2" width="156" height="92" fill="transparent" stroke="none" />, {
    icon: (p) => <path d="M44 22H116M80 22V78" {...line(p)} />,
  }),
  shape("note", "Note", ["General"], "note", 150, 100, (p) => (
    <>
      <path d="M2 2h124l32 32v60H2Z" {...body(p)} />
      <path d="M126 2v32h32" {...line(p)} />
    </>
  )),

  shape("terminator", "Start / End", ["Flowchart"], "start", 150, 64, (p) => box(p, 46)),
  shape("process", "Process", ["Flowchart"], "process", 160, 80, (p) => box(p)),
  shape("decision", "Decision", ["Flowchart"], "decision", 170, 110, diamond),
  shape("data", "Data", ["Flowchart"], "data", 160, 80, (p) => <path d="M28 2H158L132 94H2Z" {...body(p)} />),
  shape("document", "Document", ["Flowchart"], "note", 150, 90, (p) => <path d="M2 2H158V74C132 58 106 90 80 74S28 90 2 74Z" {...body(p)} />),
  shape("predefined", "Predefined process", ["Flowchart"], "process", 170, 80, (p) => (
    <>
      {box(p)}
      <path d="M22 2V94M138 2V94" {...line(p)} />
    </>
  )),
  shape("manual-input", "Manual input", ["Flowchart"], "data", 160, 80, (p) => <path d="M2 28L158 2V94H2Z" {...body(p)} />),
  shape("connector", "Connector", ["Flowchart"], "process", 56, 56, (p) => <circle cx="48" cy="48" r="44" {...body(p)} />, {
    viewBox: "0 0 96 96",
    fixedAspect: true,
    initial: "A",
  }),
  shape("database", "Database", ["Flowchart", "Architecture"], "database", 140, 110, cylinder),

  shape("external", "External entity", ["DFD"], "external", 160, 80, (p) => box(p)),
  shape("dfd-process", "Process", ["DFD"], "process", 170, 100, (p) => (
    <>
      <rect x="2" y="2" width="156" height="92" rx="14" {...body(p)} />
      <path d="M2 26H158" {...line(p)} />
    </>
  )),
  shape("data-store", "Data store", ["DFD"], "store", 170, 64, (p) => (
    <>
      <path d="M158 2H2V94H158" {...body(p)} />
      <path d="M24 2V94" {...line(p)} />
    </>
  )),

  shape("service", "Service", ["Architecture"], "service", 160, 80, (p) => box(p, 14)),
  shape("queue", "Queue", ["Architecture"], "service", 170, 70, (p) => (
    <>
      <rect x="2" y="12" width="156" height="72" rx="30" {...body(p)} />
      <path d="M128 12a12 36 0 0 1 0 72" {...line(p)} />
    </>
  )),
  shape("gateway", "API gateway", ["Architecture"], "service", 170, 90, hexagon),
  shape("client", "Client / browser", ["Architecture"], "client", 170, 100, (p) => (
    <>
      {box(p, 6)}
      <path d="M2 24H158" {...line(p)} />
      <circle cx="16" cy="13" r="3" fill={p.stroke} />
      <circle cx="28" cy="13" r="3" fill={p.stroke} />
    </>
  )),
  shape("actor", "Actor", ["Architecture", "Use Case"], "actor", 80, 120, stick, {
    viewBox: "0 0 64 96",
    fixedAspect: true,
    labelOutside: true,
    labelPos: "bottom",
  }),
  shape("layer", "Layer box", ["Architecture"], "boundary", 360, 200, dashedBox, { container: true, labelPos: "top" }),

  shape("use-case", "Use case", ["Use Case"], "use-case", 170, 84, (p) => <ellipse cx="80" cy="48" rx="78" ry="46" {...body(p)} />),
  shape("system-boundary", "System boundary", ["Use Case"], "system-boundary", 360, 300, dashedBox, { container: true, labelPos: "top" }),

  chartShape("bar", "Bar chart", (p) => <path d="M20 84V50h24v34m16 0V16h24v68m16 0V36h24v48" {...body(p)} />),
  chartShape("line", "Line chart", (p) => (
    <>
      <path d="M12 76 52 42 88 58 148 14" {...line(p)} />
      <circle cx="52" cy="42" r="5" fill={p.stroke} />
      <circle cx="88" cy="58" r="5" fill={p.stroke} />
    </>
  )),
  chartShape("pie", "Pie chart", (p) => (
    <>
      <circle cx="80" cy="48" r="40" {...body(p)} />
      <path d="M80 48V8M80 48l34 22" {...line(p)} />
    </>
  )),
  chartShape("scatter", "Scatter chart", (p) => (
    <>
      <path d="M12 10V86H150" {...line(p)} />
      {[[40, 62], [62, 40], [88, 52], [110, 26], [132, 36]].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="5" fill={p.stroke} />
      ))}
    </>
  )),
];

export const SHAPE_BY_ID: Record<string, ShapeDef> = Object.fromEntries(SHAPES.map((item) => [item.id, item]));
export const SHAPE_GROUPS = ["General", "Flowchart", "DFD", "Architecture", "Use Case", "Charts"];

export const EDGE_KINDS: EdgeKind[] = [
  { id: "straight", name: "Straight", type: "straight" },
  { id: "association", name: "Association", type: "straight", plain: true },
  { id: "elbow", name: "Elbow", type: "smoothstep" },
  { id: "curved", name: "Curved", type: "default" },
  { id: "dashed", name: "Dashed", type: "smoothstep", dashed: true },
  { id: "double", name: "Double-headed", type: "smoothstep", bidirectional: true },
  { id: "include", name: "Include", type: "smoothstep", dashed: true, caption: "«include»" },
  { id: "extend", name: "Extend", type: "smoothstep", dashed: true, caption: "«extend»" },
];
export const DEFAULT_EDGE = EDGE_KINDS.find((kind) => kind.id === "elbow")!;

const TYPE_DEFAULT_SHAPE: Record<string, string> = {
  start: "terminator", end: "terminator", process: "process", decision: "decision", data: "data",
  external: "external", store: "data-store", client: "client", service: "service", database: "database",
  boundary: "layer", note: "note", actor: "actor", "use-case": "use-case", "system-boundary": "system-boundary", chart: "chart-bar",
};

export function shapeForNode(node: Pick<DiagramNode, "type" | "data">): ShapeDef {
  const id = node.data?.shape;
  if (typeof id === "string" && SHAPE_BY_ID[id]) return SHAPE_BY_ID[id];
  return SHAPE_BY_ID[TYPE_DEFAULT_SHAPE[node.type] ?? "process"];
}

export function nodeBox(node: DiagramNode) {
  const def = shapeForNode(node);
  const data = node.data ?? {};
  return {
    x: node.position.x,
    y: node.position.y,
    w: typeof data.width === "number" ? data.width : def.width,
    h: typeof data.height === "number" ? data.height : def.height,
  };
}

export function ShapeGlyph({ shape: def, className = "h-6 w-9" }: { shape: ShapeDef; className?: string }) {
  const paint: Paint = { fill: "currentColor", fillOpacity: 0.16, stroke: "currentColor", strokeWidth: def.viewBox ? 4 : 6 };
  return (
    <svg viewBox={def.viewBox ?? "0 0 160 96"} preserveAspectRatio="xMidYMid meet" className={className} aria-hidden="true">
      {(def.icon ?? def.draw)(paint)}
    </svg>
  );
}

export function EdgeGlyph({ kind, className = "h-6 w-9" }: { kind: EdgeKind; className?: string }) {
  const path = kind.type === "smoothstep" ? "M3 18h10V6h20" : kind.type === "default" ? "M3 18C14 18 22 6 33 6" : "M3 18L33 6";
  return (
    <svg viewBox="0 0 36 24" className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d={path} strokeDasharray={kind.dashed ? "3 2" : undefined} />
      {!kind.plain && <path d="M30 2.5 34 6 30 9.5" />}
      {kind.bidirectional && <path d="M6 14.5 2 18 6 21.5" />}
    </svg>
  );
}
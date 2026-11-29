import dagre from "@dagrejs/dagre";
import type { AiDiagramOutput, DiagramPatch } from "@/lib/diagram-api";
import { validateDiagramDocument, type DiagramDocument, type DiagramEdge, type DiagramNode, type DiagramPage } from "./document";
import { SHAPE_BY_ID, nodeBox, shapeForNode } from "./shapes";

type PatchValue = NonNullable<DiagramPatch["value"]>;
type AiChart = NonNullable<PatchValue["chart"]>;

const sized = (node: DiagramNode, x: number, y: number, w = nodeBox(node).w, h = nodeBox(node).h): DiagramNode => ({
  ...node,
  position: { x, y },
  data: { ...node.data, width: w, height: h },
});

function layered(nodes: DiagramNode[], edges: DiagramEdge[], direction: "TB" | "LR"): DiagramNode[] {
  const graph = new dagre.graphlib.Graph();
  graph.setGraph({ rankdir: direction, nodesep: 60, ranksep: 90, marginx: 40, marginy: 40 });
  graph.setDefaultEdgeLabel(() => ({}));
  const ids = new Set(nodes.map((node) => node.id));
  for (const node of nodes) {
    const { w, h } = nodeBox(node);
    graph.setNode(node.id, { width: w, height: h });
  }
  for (const edge of edges) {
    if (ids.has(edge.source) && ids.has(edge.target) && edge.source !== edge.target) graph.setEdge(edge.source, edge.target);
  }
  dagre.layout(graph);
  return nodes.map((node) => {
    const point = graph.node(node.id);
    const { w, h } = nodeBox(node);
    return sized(node, point.x - w / 2, point.y - h / 2, w, h);
  });
}

function computeUseCaseLayout(nodes: DiagramNode[], edges: DiagramEdge[]): DiagramNode[] {
  const actors = nodes.filter((node) => node.type === "actor");
  const cases = nodes.filter((node) => node.type === "use-case");
  const rest = nodes.filter((node) => !["actor", "use-case", "system-boundary"].includes(node.type));
  const existing = nodes.find((node) => node.type === "system-boundary");
  const linked = (a: DiagramNode, c: DiagramNode) =>
    edges.some((edge) => (edge.source === a.id && edge.target === c.id) || (edge.source === c.id && edge.target === a.id));
  const rank = (c: DiagramNode) => {
    const index = actors.findIndex((actor) => linked(actor, c));
    return index < 0 ? actors.length : index;
  };
  const ordered = [...cases].sort((a, b) => rank(a) - rank(b));
  const columns = ordered.length > 6 ? 3 : ordered.length > 3 ? 2 : 1;
  const rows = Math.max(1, Math.ceil(ordered.length / columns));
  const cell = { w: 190, h: 84, gx: 60, gy: 44, pad: 44, head: 60 };
  const bw = columns * cell.w + (columns - 1) * cell.gx + cell.pad * 2;
  const bh = rows * cell.h + (rows - 1) * cell.gy + cell.pad + cell.head;
  const bx = 240;
  const by = 40;
  const base: DiagramNode = existing ?? { id: "system-boundary-auto", type: "system-boundary", position: { x: 0, y: 0 }, label: "System" };
  const boundary = sized(base, bx, by, bw, bh);
  const placedCases = ordered.map((node, i) =>
    sized(node, bx + cell.pad + (i % columns) * (cell.w + cell.gx), by + cell.head + Math.floor(i / columns) * (cell.h + cell.gy), cell.w, cell.h),
  );
  const column = (list: DiagramNode[], centerX: number) =>
    list.map((node, i) => {
      const { w, h } = nodeBox(node);
      const slot = (bh - cell.head) / list.length;
      return sized(node, centerX - w / 2, by + cell.head + slot * i + slot / 2 - h / 2, w, h);
    });
  const split = Math.ceil(actors.length / 2);
  const placedRest = rest.map((node, i) => sized(node, bx + i * 360, by + bh + 80));
  return [boundary, ...placedCases, ...column(actors.slice(0, split), bx - 120), ...column(actors.slice(split), bx + bw + 120), ...placedRest];
}

export function routeEdges(nodes: DiagramNode[], edges: DiagramEdge[], force = true): DiagramEdge[] {
  const boxes = new Map(nodes.map((node) => [node.id, nodeBox(node)]));
  return edges.map((edge) => {
    if (!force && edge.sourceHandle && edge.targetHandle) return edge;
    const a = boxes.get(edge.source);
    const b = boxes.get(edge.target);
    if (!a || !b) return edge;
    const dx = b.x + b.w / 2 - (a.x + a.w / 2);
    const dy = b.y + b.h / 2 - (a.y + a.h / 2);
    const horizontal = Math.abs(dx) / (a.w + b.w) > Math.abs(dy) / (a.h + b.h);
    const [sourceHandle, targetHandle] = horizontal
      ? dx >= 0 ? ["right", "left"] : ["left", "right"]
      : dy >= 0 ? ["bottom", "top"] : ["top", "bottom"];
    return { ...edge, sourceHandle, targetHandle, type: edge.type ?? "smoothstep" };
  });
}

export function placeBelow(existing: DiagramNode[], fresh: DiagramNode[]): DiagramNode[] {
  const boxes = existing.map(nodeBox);
  const left = boxes.length ? Math.min(...boxes.map((b) => b.x)) : 0;
  const bottom = boxes.length ? Math.max(...boxes.map((b) => b.y + b.h)) : 0;
  let cursor = left;
  return fresh.map((node) => {
    const { w, h } = nodeBox(node);
    const placed = sized(node, cursor, bottom + 80, w, h);
    cursor += w + 50;
    return placed;
  });
}

export function layoutPage(page: DiagramPage): DiagramPage {
  const nodes =
    page.diagramType === "usecase"
      ? computeUseCaseLayout(page.nodes, page.edges)
      : layered(page.nodes, page.edges, page.diagramType === "dfd" ? "LR" : "TB");
  return { ...page, nodes, edges: routeEdges(nodes, page.edges) };
}

const RELATIONS: Record<NonNullable<PatchValue["relation"]>, Partial<DiagramEdge>> = {
  flow: { type: "smoothstep" },
  association: { type: "straight", plain: true },
  include: { type: "smoothstep", dashed: true, label: "«include»" },
  extend: { type: "smoothstep", dashed: true, label: "«extend»" },
};

const activeOf = (doc: DiagramDocument) => doc.pages.find((page) => page.id === doc.activePageId) ?? doc.pages[0];
const chartFields = (chart: AiChart) => ({ chartType: chart.chart_type, chartData: chart.data.map(({ name, value }) => ({ name, value })) });

function buildNode(id: string, shapeId: string | null | undefined, label: string | null | undefined, chart?: AiChart | null): DiagramNode {
  const requested = SHAPE_BY_ID[shapeId ?? ""];
  const def = chart && !requested?.chart ? SHAPE_BY_ID[`chart-${chart.chart_type}`] : requested ?? SHAPE_BY_ID.process;
  return {
    id,
    type: def.type,
    position: { x: 0, y: 0 },
    label: (label?.trim() || def.initial || def.label).slice(0, 500),
    data: { shape: def.id, ...(def.chart ? (chart ? chartFields(chart) : { chartType: def.chart, chartData: [] }) : {}) },
  };
}

function updateNode(node: DiagramNode, value: PatchValue): DiagramNode {
  const def = SHAPE_BY_ID[value.shape ?? ""] ?? shapeForNode(node);
  const label = value.label?.trim();
  return {
    ...node,
    type: def.type,
    label: label ? label.slice(0, 500) : node.label,
    data: { ...node.data, shape: def.id, ...(def.chart && value.chart ? chartFields(value.chart) : {}) },
  };
}

function withPage(doc: DiagramDocument, page: DiagramPage, title?: string): DiagramDocument {
  return validateDiagramDocument({
    ...doc,
    title: title && doc.title.startsWith("Untitled") ? title.slice(0, 200) : doc.title,
    pages: doc.pages.map((item) => (item.id === page.id ? page : item)),
    updatedAt: new Date().toISOString(),
  });
}

export function applyGenerated(base: DiagramDocument, output: AiDiagramOutput): DiagramDocument {
  const unique = output.nodes.filter((node, index) => output.nodes.findIndex((other) => other.id === node.id) === index);
  const ids = new Set(unique.map((node) => node.id));
  const nodes = unique.map((node) => buildNode(node.id, node.shape, node.label, node.chart));
  const edges: DiagramEdge[] = output.edges
    .filter((edge) => ids.has(edge.source) && ids.has(edge.target) && edge.source !== edge.target)
    .map((edge, index) => ({
      id: `e${index + 1}`,
      source: edge.source,
      target: edge.target,
      ...RELATIONS[edge.relation ?? "flow"],
      ...(edge.label ? { label: edge.label.slice(0, 200) } : {}),
    }));
  return withPage(base, layoutPage({ ...activeOf(base), diagramType: output.diagram_type, nodes, edges }), output.title);
}

export function applyPatches(base: DiagramDocument, patches: DiagramPatch[]): DiagramDocument {
  const active = activeOf(base);
  let nodes = [...active.nodes];
  let edges = [...active.edges];
  const fresh = new Set<string>();
  for (const { op, id, value } of patches) {
    const v: PatchValue = value ?? {};
    switch (op) {
      case "add_node":
        if (nodes.some((node) => node.id === id)) break;
        nodes.push(buildNode(id, v.shape, v.label, v.chart));
        fresh.add(id);
        break;
      case "update_node":
        nodes = nodes.map((node) => (node.id === id ? updateNode(node, v) : node));
        break;
      case "remove_node":
        nodes = nodes.filter((node) => node.id !== id);
        break;
      case "add_edge":
        if (v.source && v.target && !edges.some((edge) => edge.id === id)) {
          edges.push({ id, source: v.source, target: v.target, ...RELATIONS[v.relation ?? "flow"], ...(v.label ? { label: v.label.slice(0, 200) } : {}) });
        }
        break;
      case "update_edge":
        edges = edges.map((edge) =>
          edge.id !== id
            ? edge
            : {
                ...edge,
                ...(v.relation ? { dashed: undefined, plain: undefined, ...RELATIONS[v.relation] } : {}),
                ...(typeof v.label === "string" ? { label: v.label.slice(0, 200) } : {}),
              },
        );
        break;
      case "remove_edge":
        edges = edges.filter((edge) => edge.id !== id);
        break;
    }
  }
  const alive = new Set(nodes.map((node) => node.id));
  edges = edges.filter((edge) => alive.has(edge.source) && alive.has(edge.target));
  const placed = new Map(placeBelow(nodes.filter((node) => !fresh.has(node.id)), nodes.filter((node) => fresh.has(node.id))).map((node) => [node.id, node]));
  nodes = nodes.map((node) => placed.get(node.id) ?? node);
  return withPage(base, { ...active, nodes, edges: routeEdges(nodes, edges, false) });
}
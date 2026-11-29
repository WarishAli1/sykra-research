import type { DiagramDocument, DiagramEdge, DiagramNode } from "./document";
import { shapeForNode } from "./shapes";
export type DrawioImportReport = {
  document: DiagramDocument;
  converted: number;
  skipped: string[];
};

const BRACKETS: Record<string, [string, string]> = {
  decision: ["{", "}"], diamond: ["{", "}"],
  terminator: ["([", "])"], ellipse: ["([", "])"], "use-case": ["([", "])"], actor: ["([", "])"],
  cylinder: ["[(", ")]"], database: ["[(", ")]"],
  connector: ["((", "))"],
  data: ["[/", "/]"], "manual-input": ["[/", "/]"],
  hexagon: ["{{", "}}"], gateway: ["{{", "}}"],
  rounded: ["(", ")"], service: ["(", ")"], "dfd-process": ["(", ")"],
};

export function exportMermaid(document: DiagramDocument): string {
  const page = document.pages.find((item) => item.id === document.activePageId) ?? document.pages[0];
  const ids = new Map<string, string>();
  const lines = [`flowchart ${page.diagramType === "dfd" ? "LR" : "TD"}`];
  for (const node of page.nodes) {
    const def = shapeForNode(node);
    if (def.chart) {
      lines.push(`  %% chart "${node.label.replace(/[\r\n%]/g, " ")}" is not representable in Mermaid`);
      continue;
    }
    const id = `n${ids.size + 1}`;
    ids.set(node.id, id);
    const [open, close] = BRACKETS[def.id] ?? ["[", "]"];
    lines.push(`  ${id}${open}"${node.label.replace(/"/g, "#quot;").replace(/\r?\n/g, "<br/>")}"${close}`);
  }
  for (const edge of page.edges) {
    const from = ids.get(edge.source);
    const to = ids.get(edge.target);
    if (!from || !to) continue;
    const arrow = edge.plain ? "---" : edge.dashed ? (edge.bidirectional ? "<-.->" : "-.->") : edge.bidirectional ? "<-->" : "-->";
    const label = edge.label ? `|${edge.label.replace(/[|"]/g, "")}|` : "";
    lines.push(`  ${from} ${arrow}${label} ${to}`);
  }
  return lines.join("\n");
}

export type DiagramSnapshot = { id: string; createdAt: string; document: DiagramDocument };
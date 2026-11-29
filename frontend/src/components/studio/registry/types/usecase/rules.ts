import type { DiagramIssue } from "../../definition";
import type { DiagramDocument, DiagramNode } from "../../../core/document";
import { nodeBox } from "../../../core/shapes";

export function validateUseCase(document: DiagramDocument): DiagramIssue[] {
  const page = document.pages.find((item) => item.id === document.activePageId) ?? document.pages[0];
  const issues: DiagramIssue[] = [];
  const nodes = new Map(page.nodes.map((node) => [node.id, node]));
  const warn = (id: string, message: string, targetIds: string[], ruleId: string, severity: "warning" | "info" = "warning") =>
    issues.push({ id, severity, message, targetIds, ruleId });

  for (const edge of page.edges) {
    const source = nodes.get(edge.source);
    const target = nodes.get(edge.target);
    if (!source || !target) {
      warn(`usecase-orphan-edge-${edge.id}`, "This relationship points to a missing element.", [edge.id], "usecase-orphan-edge");
    } else if (source.type === "actor" && target.type === "actor") {
      warn(`usecase-actor-actor-${edge.id}`, "Actors should not connect directly to each other.", [edge.id], "usecase-actor-actor");
    }
  }

  const useCases = page.nodes.filter((item) => item.type === "use-case");
  for (const node of useCases) {
    if (!page.edges.some((edge) => edge.source === node.id || edge.target === node.id)) {
      warn(`usecase-isolated-${node.id}`, "This use case has no actor or relationship.", [node.id], "usecase-isolated", "info");
    }
  }

  const boundary = page.nodes.find((item) => item.type === "system-boundary");
  if (!boundary) {
    if (useCases.length) warn("usecase-no-boundary", "Add a system boundary around the use cases.", [], "usecase-no-boundary", "info");
    return issues;
  }
  const b = nodeBox(boundary);
  const inside = (node: DiagramNode) => {
    const c = nodeBox(node);
    const cx = c.x + c.w / 2;
    const cy = c.y + c.h / 2;
    return cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h;
  };
  for (const node of useCases.filter((item) => !inside(item))) {
    warn(`usecase-outside-${node.id}`, "This use case is outside the system boundary.", [node.id], "usecase-outside-boundary");
  }
  for (const node of page.nodes.filter((item) => item.type === "actor" && inside(item))) {
    warn(`usecase-actor-inside-${node.id}`, "Actors belong outside the system boundary.", [node.id], "usecase-actor-inside");
  }
  return issues;
}
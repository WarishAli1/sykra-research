import type { DiagramIssue } from "../../definition";
import type { DiagramDocument } from "../../../core/document";

const COMPONENTS = new Set(["client", "service", "database", "actor"]);

export function validate(document: DiagramDocument): DiagramIssue[] {
  const page = document.pages.find((item) => item.id === document.activePageId) ?? document.pages[0];
  const nodes = new Map(page.nodes.map((node) => [node.id, node]));
  const connected = new Set(page.edges.flatMap((edge) => [edge.source, edge.target]));
  const issues: DiagramIssue[] = [];

  for (const node of page.nodes) {
    if (COMPONENTS.has(node.type) && !connected.has(node.id)) {
      issues.push({ id: `architecture-isolated-${node.id}`, severity: "info", message: "This component is isolated.", targetIds: [node.id], ruleId: "architecture-isolated" });
    }
  }
  for (const edge of page.edges) {
    const source = nodes.get(edge.source);
    const target = nodes.get(edge.target);
    if (!source || !target) continue;
    const pair = new Set([source.type, target.type]);
    if (pair.has("client") && pair.has("database")) {
      issues.push({ id: `architecture-direct-db-${edge.id}`, severity: "warning", message: "A client should not connect directly to a database.", targetIds: [edge.id, source.id, target.id], ruleId: "architecture-no-direct-client-db" });
    }
    if (!edge.label?.trim()) {
      issues.push({ id: `architecture-unlabeled-${edge.id}`, severity: "info", message: "Label this connection with its protocol or purpose.", targetIds: [edge.id], ruleId: "architecture-labeled-edge" });
    }
  }
  return issues;
}
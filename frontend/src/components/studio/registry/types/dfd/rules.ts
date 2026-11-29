import type { DiagramIssue } from "../../definition";
import type { DiagramDocument } from "../../../core/document";

const DFD_TYPES = new Set(["external", "process", "store"]);
const INVALID_PAIRS = new Set(["store:store", "external:external", "external:store", "store:external"]);

export function validate(document: DiagramDocument): DiagramIssue[] {
  const page = document.pages.find((item) => item.id === document.activePageId) ?? document.pages[0];
  const issues: DiagramIssue[] = [];
  const nodes = new Map(page.nodes.map((node) => [node.id, node]));
  const inbound = new Map<string, number>();
  const outbound = new Map<string, number>();

  for (const edge of page.edges) {
    const source = nodes.get(edge.source);
    const target = nodes.get(edge.target);
    if (!source || !target) continue;
    outbound.set(source.id, (outbound.get(source.id) ?? 0) + 1);
    inbound.set(target.id, (inbound.get(target.id) ?? 0) + 1);
    if (source.id === target.id || INVALID_PAIRS.has(`${source.type}:${target.type}`)) {
      issues.push({ id: `dfd-pair-${edge.id}`, severity: "warning", message: "A data flow must pass through a Process.", targetIds: [edge.id, source.id, target.id], ruleId: "dfd-valid-pair" });
    }
    if (!edge.label?.trim()) {
      issues.push({ id: `dfd-label-${edge.id}`, severity: "warning", message: "Data flows need a label.", targetIds: [edge.id], ruleId: "dfd-labeled-flow" });
    }
  }

  const names = new Map<string, string[]>();
  for (const node of page.nodes) {
    if (!DFD_TYPES.has(node.type)) continue;
    const key = node.label.trim().toLowerCase();
    names.set(key, [...(names.get(key) ?? []), node.id]);
    const balanced = inbound.get(node.id) && outbound.get(node.id);
    if (node.type === "process" && !balanced) {
      issues.push({ id: `dfd-process-${node.id}`, severity: "warning", message: "Every Process needs an input and an output.", targetIds: [node.id], ruleId: "dfd-process-input-output" });
    }
    if (node.type === "store" && !balanced) {
      issues.push({ id: `dfd-store-${node.id}`, severity: "info", message: "A Data Store should have a reader and a writer.", targetIds: [node.id], ruleId: "dfd-store-reader-writer" });
    }
  }
  for (const ids of names.values()) {
    if (ids.length > 1) issues.push({ id: `dfd-duplicate-${ids.join("-")}`, severity: "warning", message: "Element names should be unique.", targetIds: ids, ruleId: "dfd-unique-names" });
  }
  return issues;
}
import type { ChatTurn, StreamEvent, ChatResponse } from "./types";

export function reduceStreamEvent(prev: ChatTurn, event: StreamEvent): Partial<ChatTurn> {
  switch (event.type) {
    case "progress":
      return {
        statusLabel: event.label,
        statusSteps: [...(prev.statusSteps ?? []),
          { stage: event.stage ?? "default", label: event.label, detail: event.detail, items: event.items }],
      };
    case "token":
      return event.kind === "preview"
        ? { previewText: (prev.previewText ?? "") + event.text, statusLabel: undefined }
        : { text: prev.text + event.text, statusLabel: undefined };
    case "artifact": {
      const artifacts = { ...(prev.artifacts ?? {}) };
      if (event.artifact_type === "chart") { artifacts.chartUrl = event.url; artifacts.chartSpecRaw = event.raw_spec ?? null; }
      else if (event.artifact_type === "comparison_table") { artifacts.comparisonTableMarkdown = event.markdown; artifacts.comparisonTableCaption = event.caption ?? null; }
      else if (event.artifact_type === "graph_entities") { artifacts.graphEntities = event.entities; }
      return { artifacts, chartUrl: artifacts.chartUrl ?? prev.chartUrl };
    }
    case "filename":
      return { filename: event.filename };
    case "result": {
      const res = event.payload as ChatResponse;
      const finalAnswer = (res.answer ?? "").trim();
      return {
        text: finalAnswer && finalAnswer !== (prev.text ?? "").trim() ? res.answer : prev.text,
        papers: res.papers, citations: res.citations,
        papersBelowThreshold: res.papers_below_threshold,
        references: res.references, responseMode: res.response_mode,
        streaming: false, statusLabel: undefined, methodNote: res.method_note,
        turnId: res.turn_id, chartUrl: res.chart_url ?? null,
        filename: res.filename || undefined, reportPlan: res.report_plan ?? null,
        sections: res.sections ?? [], informationNeeds: res.information_needs ?? [],
        complexityScore: res.complexity_score ?? 0, disclaimer: res.disclaimer ?? null,
      };
    }
    case "done":
      return { streaming: false, statusLabel: undefined };
    case "cancelled":
      return { streaming: false, stopped: true, statusLabel: undefined };
    case "error":
      return { streaming: false, statusLabel: undefined };
    default:
      return {};
  }
}
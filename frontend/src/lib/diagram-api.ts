import type { DiagramDocument } from "@/components/studio/core/document";

const API_BASE_URL = (process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:8000/api").replace(/\/$/, "");

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}/diagrams${path}`, {
    ...init,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!response.ok) {
    let detail = "";
    try {
      const body = await response.json();
      if (typeof body?.detail === "string") detail = body.detail;
    } catch {
      detail = "";
    }
    throw new Error(detail || `Diagram request failed (${response.status})`);
  }
  return response.json() as Promise<T>;
}

type PageType = DiagramDocument["pages"][number]["diagramType"];
export type AiChart = { chart_type: "bar" | "line" | "pie" | "scatter"; data: Array<{ name: string; value: number }> };
export type AiRelation = "flow" | "association" | "include" | "extend";
export type AiDiagramOutput = {
  reply: string;
  diagram_type: PageType;
  title: string;
  nodes: Array<{ id: string; shape: string; label: string; chart?: AiChart | null }>;
  edges: Array<{ id: string; source: string; target: string; label?: string | null; relation?: AiRelation }>;
};
export type DiagramPatch = {
  op: "add_node" | "update_node" | "remove_node" | "add_edge" | "update_edge" | "remove_edge";
  id: string;
  value?: { shape?: string | null; label?: string | null; source?: string | null; target?: string | null; relation?: AiRelation | null; chart?: AiChart | null } | null;
};

export type SavedDiagram = { id: string; title: string; document: DiagramDocument };

export const diagramApi = {
  list(sessionId: string): Promise<{ documents: SavedDiagram[] }> {
    return request(`/session/${encodeURIComponent(sessionId)}`);
  },
  create(sessionId: string, document: DiagramDocument): Promise<SavedDiagram> {
    return request("", {
      method: "POST",
      body: JSON.stringify({ session_id: sessionId, title: document.title, document }),
    });
  },
  update(id: string, sessionId: string, document: DiagramDocument): Promise<SavedDiagram> {
    return request(`/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ session_id: sessionId, title: document.title, document }),
    });
  },
  generate(sessionId: string, diagramType: PageType, instruction: string): Promise<AiDiagramOutput> {
    return request("/ai/generate", { method: "POST", body: JSON.stringify({ session_id: sessionId, diagram_type: diagramType, instruction }) });
  },
  edit(sessionId: string, document: DiagramDocument, instruction: string): Promise<{ reply: string; patches: DiagramPatch[] }> {
    return request("/ai/edit", { method: "POST", body: JSON.stringify({ session_id: sessionId, document, instruction }) });
  },
};

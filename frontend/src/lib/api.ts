import type {
  ChatRequest,
  ChatResponse,
  ClustersResponse,
  ContradictionsResponse,
  FocusModeResponse,
  FollowupRequest,
  FollowupResponse,
  FullGraphData,
  PdfExportRequest,
  RegenerateRequest,
  SessionPapersResponse,
  StreamEvent,
  UploadResponse,
  UploadStreamEvent,
  GraphViewRequest,
  GraphPathResponse,
  GraphViewResponse,
  GraphPathRequest,
  SuggestMatch,
  Paper,
  ReportPrepareRequest,
  ReportPrepareResponse, 
  ReportStructureDraft,
  ReportStreamEvent,
  ReportArtifact,
  StatusStep,
  EvidenceMode,
  ReportListItem,
  SessionFile,
} from "./types";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

const API_BASE_URL = (process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:8000/api").replace(/\/$/, "");
const BACKEND_ORIGIN = API_BASE_URL.replace(/\/api$/, "");

export function resolveAssetUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  return `${BACKEND_ORIGIN}${path.startsWith("/") ? "" : "/"}${path}`;
}

const UPLOAD_SCHEME = /^user_upload:\/\//i;

export function resolvePdfUrl(paper: {
  file_url?: string | null;
  link?: string;
}): string | null {
  for (const raw of [paper.file_url, paper.link]) {
    if (!raw) continue;
    const cleaned = raw.replace(UPLOAD_SCHEME, "").trim();
    if (/^https?:\/\//i.test(cleaned)) return cleaned;
  }
  return null;
}

export class ApiAbortError extends Error {
  constructor() {
    super("Request was cancelled.");
    this.name = "ApiAbortError";
  }
}

async function request<T>(path: string, init: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      credentials: "include",
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") {
      throw new ApiAbortError();
    }
    throw e;
  }

  if (!response.ok) {
    let message = `Request failed with status ${response.status}`;
    try {
      const data = (await response.json()) as { detail?: string | { message?: string } };
      if (typeof data.detail === "string") {
        message = data.detail;
      } else if (data.detail && typeof data.detail === "object" && "message" in data.detail) {
        message = data.detail.message ?? message;
      }
    } catch {
      const text = await response.text();
      if (text) message = text;
    }
    throw new ApiError(message, response.status);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

async function requestBlob(path: string, init: RequestInit): Promise<Blob> {
  const response = await fetch(`${API_BASE_URL}${path}`, { ...init, credentials: "include" });
  if (!response.ok) {
    let message = `Request failed with status ${response.status}`;
    try {
      const data = (await response.json()) as { detail?: string };
      if (typeof data.detail === "string") message = data.detail;
    } catch {
    }
    throw new ApiError(message, response.status);
  }
  return await response.blob();
}

function queryString(params: Record<string, string | undefined>): string {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) searchParams.set(key, value);
  }
  const query = searchParams.toString();
  return query ? `?${query}` : "";
}

async function streamRequest<T>(
  path: string,
  init: RequestInit,
  onEvent: (event: T) => void
): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { ...init, credentials: "include" });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") {
      throw new ApiAbortError();
    }
    throw e;
  }

  if (!response.ok || !response.body) {
    let message = `Request failed with status ${response.status}`;
    try {
      const data = (await response.json()) as { detail?: string };
      if (typeof data.detail === "string") message = data.detail;
    } catch {
    }
    throw new ApiError(message, response.status);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      let boundary: number;
      while ((boundary = buffer.indexOf("\n\n")) !== -1) {
        const frame = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);

        const line = frame.split("\n").find((l) => l.startsWith("data:"));
        if (!line) continue;

        const jsonStr = line.slice(5).trim();
        if (!jsonStr) continue;

        try {
          const parsed = JSON.parse(jsonStr) as T;
          onEvent(parsed);
        } catch {
        }
      }
    }
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") {
      throw new ApiAbortError();
    }
    throw e;
  }
}

export const api = {
  me(): Promise<{ id: string; email: string; name: string | null; image: string | null }> {
    return request("/auth/me", { method: "GET" });
  },
  listChats(before?: string, sessionId?: string): Promise<{ id: string; session_id?: string; session_name?: string | null; title: string; created_at: string; updated_at: string; pinned_at?: string | null }[]> {
    const query = queryString({ before, session_id: sessionId });
    return request(`/chats${query}`, { method: "GET" });
  },
  listSessions(): Promise<{ id: string; name: string; created_at: string; updated_at: string; chat_count: number; paper_count: number }[]> {
    return request("/sessions", { method: "GET" });
  },
  listLibraryPapers(sessionId: string, chatId?: string): Promise<Paper[]> {
    return request(`/library/session/${encodeURIComponent(sessionId)}/papers${queryString({ chat_id: chatId })}`, { method: "GET" });
  },
  listFiles(sessionId: string): Promise<SessionFile[]> {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    return request<SessionFile[]>(`/files/${encodeURIComponent(sessionId)}`, { method: "GET", signal: controller.signal })
      .finally(() => window.clearTimeout(timeout));
  },
  deleteFile(sessionId: string, fileId: string): Promise<{ status: string; references_removed: number }> {
    return request(`/files/${encodeURIComponent(sessionId)}/${encodeURIComponent(fileId)}`, { method: "DELETE" });
  },
  linkFile(sessionId: string, fileId: string, destination: { chat_id?: string; report_id?: string }): Promise<{ status: string; indexed: boolean }> {
    return request(`/files/${encodeURIComponent(sessionId)}/${encodeURIComponent(fileId)}/link`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(destination),
    });
  },
  createSession(name: string): Promise<{ id: string; name: string }> {
    return request("/sessions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
  },
  getSession(sessionId: string): Promise<{ id: string; name: string }> {
    return request(`/sessions/${encodeURIComponent(sessionId)}`, { method: "GET" });
  },
  renameSession(sessionId: string, name: string): Promise<{ id: string; name: string; updated_at: string }> {
    return request(`/sessions/${encodeURIComponent(sessionId)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
  },
  deleteSession(sessionId: string) {
    return request<void>(`/sessions/${encodeURIComponent(sessionId)}`, { method: "DELETE" });
  },
  createChat(sessionId: string): Promise<{ id: string; session_id: string; title: string; created_at: string; updated_at: string }> {
    return request(`/sessions/${encodeURIComponent(sessionId)}/chats`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}) });
  },
  reportPrepare: (body: ReportPrepareRequest, signal?: AbortSignal) =>
    request<ReportPrepareResponse>("/report/prepare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    }),
  reportFromChat: (body: { session_id: string; message_id: string; title?: string }) =>
    request<{ chat_id: string; message_id: string }>("/report/from-chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  reportStructure: (body: { query: string; session_id?: string; evidence_mode?: EvidenceMode; guideline_text?: string | null }, signal?: AbortSignal) =>
    request<ReportStructureDraft>("/report/structure", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body), signal,
    }),

  reportRunStream: (body: Record<string, unknown>, onEvent: (e: ReportStreamEvent) => void, signal?: AbortSignal) =>
    streamRequest("/report/run/stream", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body), signal,
    }, onEvent),

  reportLatest: (sessionId: string) =>
    request<{ chat_id: string; message_id: string; artifact: ReportArtifact; created_at: string; status_steps?: StatusStep[] } | null>(
      `/report/latest/${encodeURIComponent(sessionId)}`, { method: "GET" }),

  reportRefineStream: (body: { chat_id: string; message_id: string; instruction: string; request_id: string; guideline_text?: string | null; data_text?: string | null; has_upload?: boolean }, onEvent: (e: ReportStreamEvent) => void, signal?: AbortSignal) =>
    streamRequest("/report/refine/stream", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body), signal,
    }, onEvent),
  
  reportPatchSections: (body: { chat_id: string; message_id: string; title?: string; title_html?: string; sections: { section_id: string; content?: string; title?: string; html?: string; title_html?: string }[]; base_version?: number; }, opts?: { keepalive?: boolean }) =>
    request<{ ok: boolean; answer: string; version: number }>("/report/sections", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      keepalive: opts?.keepalive,
    }),

  reportList: (sessionId: string) =>
    request<ReportListItem[]>(`/report/list/${encodeURIComponent(sessionId)}`, { method: "GET" }),

  reportGet: (sessionId: string, messageId: string) =>
    request<{ chat_id: string; message_id: string; artifact: ReportArtifact; created_at: string; status_steps?: StatusStep[] }>(
      `/report/${encodeURIComponent(sessionId)}/message/${encodeURIComponent(messageId)}`,
      { method: "GET" }),
    
  reportDelete: (sessionId: string, chatId: string) =>
    request<{ ok: boolean }>(`/report/${encodeURIComponent(sessionId)}/chat/${encodeURIComponent(chatId)}`,
      { method: "DELETE" }),

  reportGuidelineText: (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return request<{ text: string }>("/report/guideline-text", { method: "POST", body: fd });
  },
  getChat(chatId: string): Promise<{ id: string; role: string; content: string; citations: Record<string, unknown>; status: string; created_at: string }[]> {
    return request(`/chats/${encodeURIComponent(chatId)}`, { method: "GET" });
  },
  renameChat(chatId: string, title: string) {
    return request<{ id: string; title: string; updated_at: string }>(`/chats/${encodeURIComponent(chatId)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title }) });
  },
  pinChat(chatId: string) {
    return request<{ id: string; title: string; pinned_at: string | null }>(`/chats/${encodeURIComponent(chatId)}/pin`, { method: "PATCH" });
  },
  deleteChat(chatId: string) {
    return request<void>(`/chats/${encodeURIComponent(chatId)}`, { method: "DELETE" });
  },
  chat(payload: ChatRequest, signal?: AbortSignal): Promise<ChatResponse> {
    return request<ChatResponse>("/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal,
    });
  },

  chatStream(payload: ChatRequest, onEvent: (event: StreamEvent) => void, signal?: AbortSignal): Promise<void> {
    return streamRequest(
      "/chat/stream",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal,
      },
      onEvent
    );
  },

  followup(payload: FollowupRequest, signal?: AbortSignal): Promise<FollowupResponse> {
    return request<FollowupResponse>("/followup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal,
    });
  },

  followupStream(payload: FollowupRequest, onEvent: (event: StreamEvent) => void, signal?: AbortSignal): Promise<void> {
    return streamRequest(
      "/followup/stream",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal,
      },
      onEvent
    );
  },
  chatGenerationStream: (
    messageId: string,
    onEvent: (event: StreamEvent) => void,
    signal?: AbortSignal,
    since = 0,
  ) =>
    streamRequest<StreamEvent>(
      `/chat/generation/${encodeURIComponent(messageId)}${queryString({ since: String(since) })}`,
      { method: "GET", signal },
      onEvent,
    ),
  cancelStream(requestId: string): Promise<{ cancelled: boolean }> {
    return request<{ cancelled: boolean }>(`/chat/cancel/${encodeURIComponent(requestId)}`, {
      method: "POST",
    });
  },

  cancelUploadStream(requestId: string): Promise<{ cancelled: boolean }> {
    return request<{ cancelled: boolean }>(`/upload/cancel/${encodeURIComponent(requestId)}`, {
      method: "POST",
    });
  },

  chatRegenerate(payload: RegenerateRequest, signal?: AbortSignal): Promise<ChatResponse> {
    return request<ChatResponse>("/chat/regenerate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal,
    });
  },

  uploadPdf(file: File, sessionId: string): Promise<UploadResponse> {
    const formData = new FormData();
    formData.append("file", file);
    return request<UploadResponse>(`/upload${queryString({ session_id: sessionId })}`, {
      method: "POST",
      body: formData,
    });
  },

  getClusters(sessionId: string, chatId?: string): Promise<ClustersResponse> {
    return request<ClustersResponse>(
      `/graph/${encodeURIComponent(sessionId)}/clusters${queryString({ chat_id: chatId })}`,
      { method: "GET" }
    );
  },

  getFocus(paperLink: string): Promise<FocusModeResponse> {
    return request<FocusModeResponse>(
      `/graph/paper/focus${queryString({ paper_link: paperLink })}`,
      { method: "GET" }
    );
  },

  getContradictions(sessionId: string): Promise<ContradictionsResponse> {
    return request<ContradictionsResponse>(
      `/graph/${encodeURIComponent(sessionId)}/contradictions`,
      { method: "GET" }
    );
  },

  getFullGraph(sessionId: string): Promise<FullGraphData> {
    return request<FullGraphData>(`/graph/${encodeURIComponent(sessionId)}/full`, {
      method: "GET",
    });
  },

  getTurnGraph(sessionId: string, turnId: string): Promise<FullGraphData> {
    return request<FullGraphData>(
      `/graph/${encodeURIComponent(sessionId)}/turn/${encodeURIComponent(turnId)}/full`,
      { method: "GET" }
    );
  },

  graphView(sessionId: string, payload: GraphViewRequest): Promise<GraphViewResponse> {
    return request<GraphViewResponse>(`/graph/${encodeURIComponent(sessionId)}/view`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  },
  graphPath(sessionId: string, payload: GraphPathRequest): Promise<GraphPathResponse> {
    return request<GraphPathResponse>(`/graph/${encodeURIComponent(sessionId)}/path`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  },
  suggestGraph(sessionId: string, q: string, chatId?: string): Promise<{ matches: SuggestMatch[] }> {
    return request(`/graph/${encodeURIComponent(sessionId)}/suggest${queryString({ q, chat_id: chatId })}`, { method: "GET" });
  },

  exportPdf(payload: PdfExportRequest): Promise<Blob> {
    return requestBlob("/export/pdf", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  },

  uploadPdfStream(file: File, sessionId: string, onEvent: (event: UploadStreamEvent) => void, signal?: AbortSignal, requestId?: string, chatId?: string, source: "chat" | "report" | "files" = "chat"): Promise<void> {    const formData = new FormData();
    formData.append("file", file);
    return streamRequest(
      `/upload/stream${queryString({ session_id: sessionId, request_id: requestId, chat_id: chatId, source })}`,
      { method: "POST", body: formData, signal },
      onEvent
    );
  },

  getFilename(turnId: string): Promise<{ turn_id: string; filename: string | null }> {
    return request(`/filename/${encodeURIComponent(turnId)}`, { method: "GET" });
  },

  async pollFilename(
    turnId: string,
    opts?: { timeoutMs?: number; intervalMs?: number }
  ): Promise<string | null> {
    const timeoutMs = opts?.timeoutMs ?? 20000;
    const intervalMs = opts?.intervalMs ?? 1200;
    const startedAt = Date.now();

    while (Date.now() - startedAt < timeoutMs) {
      try {
        const res = await api.getFilename(turnId);
        if (res.filename) return res.filename;
      } catch {
      }
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }

    return null;
  },

  deleteUploadedPdf(sessionId: string, link: string, chatId?: string) {
    return request<{ success: boolean }>(
      `/uploads/${sessionId}${queryString({ link, chat_id: chatId })}`,
      {
        method: "DELETE",
      }
    );
  },
  ensureGraph(sessionId: string, force = false, chatId?: string): Promise<FullGraphData> {
    const q = queryString({ force: force ? "true" : undefined, chat_id: chatId });
    return request<FullGraphData>(
      `/graph/${encodeURIComponent(sessionId)}/ensure${q ? `?${q}` : ""}`,
      { method: "GET" }
    );
  },
  queryGraph(sessionId: string, q: string, chatId?: string): Promise<{ matches: { id: string; name: string; type: string; score: number }[] }> {
    return request(`/graph/${encodeURIComponent(sessionId)}/query`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ q, chat_id: chatId }),
    });
  },
};
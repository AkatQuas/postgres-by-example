export type Toc = {
  book: { title: string; description: string };
  sections: { title: string; items: { id: string; number: string; title: string }[] }[];
};

export type Lesson = {
  id: string;
  number: string;
  title: string;
  markdown: string;
  source: string;
  notes?: string[];
  dump?: boolean;
  twoTabs?: boolean;
};

export type SessionInfo = {
  database: string;
  searchPath: string;
  inTransaction: boolean;
  aborted: boolean;
  dirty: string[];
  leftoverSearchPath: boolean;
};

export type StatementResult = {
  sql: string;
  summary: string;
  command: string | null;
  rowCount: number | null;
  durationMs: number;
  columns: { name: string; type: string }[];
  rows: unknown[][];
  truncated: boolean;
  notices: { severity: string; message: string; detail?: string; hint?: string }[];
  error: {
    severity?: string;
    message: string;
    detail?: string;
    hint?: string;
    position?: string;
    code?: string;
  } | null;
  copyCsv?: string;
  explainText?: string;
};

function sessionId(): string {
  const key = "pbe.session";
  let id = sessionStorage.getItem(key);
  if (!id) {
    id = crypto.randomUUID();
    sessionStorage.setItem(key, id);
  }
  return id;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      "X-Session-Id": sessionId(),
      ...(init?.headers ?? {}),
    },
  });
  const body = await res.json();
  if (!res.ok) {
    const error = new Error(body.error ?? res.statusText) as Error & { status?: number; body?: unknown };
    error.status = res.status;
    error.body = body;
    throw error;
  }
  return body as T;
}

export const api = {
  health: () => request<{ ok: boolean; serverVersion: string; vectorVersion: string }>("/api/health"),
  toc: () => request<Toc>("/api/toc"),
  intro: () => request<{ id: string; title: string; markdown: string }>("/api/intro"),
  lesson: (id: string) => request<Lesson>(`/api/lessons/${id}`),
  session: (lessonId: string) => request<SessionInfo>(`/api/session?lessonId=${encodeURIComponent(lessonId)}`),
  execute: (sql: string) =>
    request<{ results: StatementResult[]; session: SessionInfo }>("/api/execute", {
      method: "POST",
      body: JSON.stringify({ sql }),
    }),
  reset: (lessonId: string, force = false) =>
    request<{ ok: boolean }>("/api/reset", {
      method: "POST",
      body: JSON.stringify({ lessonId, force }),
    }),
  runLesson: (lessonId: string) =>
    request<{ results: StatementResult[]; sql: string }>("/api/run-lesson", {
      method: "POST",
      body: JSON.stringify({ lessonId }),
    }),
  restoreSearchPath: () => request("/api/session/restore-search-path", { method: "POST" }),
  dump: () => request<{ sql: string; objects: string[] }>("/api/dump"),
};

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { sql } from "@codemirror/lang-sql";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AlertTriangle, Check, CircleAlert, Moon, Play, RotateCcw, Sun, X } from "lucide-react";
import { api, type Lesson, type SessionInfo, type StatementResult, type Toc } from "./api";
import { ExplainPanel } from "./ExplainPanel";
import { applyTheme, readTheme, type Theme } from "./theme";

const LESSON_KEY = "pbe.lesson";
const sqlKey = (id: string) => `pbe.sql.${id}`;

function currentStatement(source: string, offset: number): string {
  const parts: { start: number; end: number; text: string }[] = [];
  let buf = "";
  let start = 0;
  let i = 0;
  const push = (end: number) => {
    const text = buf.trim();
    if (text) parts.push({ start, end, text });
    buf = "";
    start = end;
  };
  while (i < source.length) {
    const c = source[i];
    if (c === "-" && source[i + 1] === "-") {
      const nl = source.indexOf("\n", i);
      const chunk = nl === -1 ? source.slice(i) : source.slice(i, nl + 1);
      buf += chunk;
      i += chunk.length;
      continue;
    }
    if (c === "'") {
      buf += c;
      i += 1;
      while (i < source.length) {
        buf += source[i];
        if (source[i] === "'" && source[i + 1] === "'") {
          buf += "'";
          i += 2;
          continue;
        }
        if (source[i] === "'") {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    if (c === ";") {
      buf += c;
      push(i + 1);
      i += 1;
      start = i;
      continue;
    }
    buf += c;
    i += 1;
  }
  push(source.length);
  const hit = parts.find((part) => offset >= part.start && offset <= part.end);
  return (hit ?? parts[parts.length - 1])?.text.replace(/;+\s*$/, "") ?? source;
}

export default function App() {
  const [toc, setToc] = useState<Toc | null>(null);
  const [health, setHealth] = useState<string>("Connecting…");
  const [lessonId, setLessonId] = useState(() => localStorage.getItem(LESSON_KEY) ?? "get-started");
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [intro, setIntro] = useState<string | null>(null);
  const [sqlText, setSqlText] = useState("");
  const [results, setResults] = useState<StatementResult[]>([]);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [dirtyHintDismissed, setDirtyHintDismissed] = useState(false);
  const [dump, setDump] = useState<{ sql: string; objects: string[] } | null>(null);
  const [theme, setTheme] = useState<Theme>(() => readTheme());
  const cursorRef = useRef(0);
  const selectionRef = useRef("");

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 1800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const dirty = lessonId !== "get-started" && Boolean(session?.dirty?.length);

  useEffect(() => {
    setDirtyHintDismissed(false);
  }, [lessonId]);

  useEffect(() => {
    if (!dirty) setDirtyHintDismissed(false);
  }, [dirty]);

  const refreshSession = useCallback(async (id: string) => {
    try {
      setSession(await api.session(id));
    } catch (err) {
      setMessage((err as Error).message);
    }
  }, []);

  useEffect(() => {
    api.health()
      .then((info) => setHealth(`PostgreSQL ${info.serverVersion} · pgvector ${info.vectorVersion}`))
      .catch((err: Error) => setHealth(err.message));
    api.toc().then(setToc).catch((err: Error) => setMessage(err.message));
  }, []);

  useEffect(() => {
    let cancelled = false;
    localStorage.setItem(LESSON_KEY, lessonId);
    if (lessonId === "get-started") {
      setLesson(null);
      setResults([]);
      setDump(null);
      api.intro().then((data) => {
        if (!cancelled) setIntro(data.markdown);
      }).catch((err: Error) => setMessage(err.message));
      void refreshSession("first-query");
      return () => {
        cancelled = true;
      };
    }
    api.lesson(lessonId).then((data) => {
      if (cancelled) return;
      setLesson(data);
      const saved = localStorage.getItem(sqlKey(data.id));
      setSqlText(saved ?? data.source);
      setResults([]);
      setDump(null);
      void refreshSession(data.id);
    }).catch((err: Error) => setMessage(err.message));
    return () => {
      cancelled = true;
    };
  }, [lessonId, refreshSession]);

  useEffect(() => {
    if (lesson) localStorage.setItem(sqlKey(lesson.id), sqlText);
  }, [lesson, sqlText]);

  const switchLesson = (id: string) => {
    if (session?.inTransaction) {
      setMessage("This tab is in a transaction. COMMIT or ROLLBACK before switching lessons.");
      return;
    }
    setLessonId(id);
    setMessage(null);
  };

  const runSql = async (text: string) => {
    setBusy(true);
    setMessage(null);
    try {
      const response = await api.execute(text);
      setResults(response.results);
      await refreshSession(lessonId);
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const runCurrent = () => {
    const selected = selectionRef.current.trim();
    if (selected) return runSql(selected);
    return runSql(currentStatement(sqlText, cursorRef.current));
  };

  const resetLesson = async (force = false) => {
    if (!lesson) return;
    setBusy(true);
    try {
      await api.reset(lesson.id, force);
      setSqlText(lesson.source);
      localStorage.removeItem(sqlKey(lesson.id));
      setResults([]);
      await refreshSession(lesson.id);
      setToast("Reset");
    } catch (err) {
      const error = err as Error & { status?: number };
      if (error.status === 409 && error.message.includes("Another browser tab")) {
        if (confirm(`${error.message}\n\nReset anyway?`)) {
          await resetLesson(true);
          return;
        }
      }
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  };

  const runLessonExample = async () => {
    if (!lesson) return;
    setBusy(true);
    try {
      const response = await api.runLesson(lesson.id);
      setSqlText(response.sql);
      setResults(response.results);
      await refreshSession(lesson.id);
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const markdownComponents = useMemo(
    () => ({
      pre: ({ children }: { children?: ReactNode }) => <div className="relative my-3">{children}</div>,
      code: ({ className, children }: { className?: string; children?: ReactNode }) => {
        const text = String(children ?? "").replace(/\n$/, "");
        const isBlock = Boolean(className) || text.includes("\n");
        if (!isBlock) return <code className={className}>{children}</code>;
        const language = className?.replace("language-", "") ?? "";
        const canPut = language === "sql" || language === "";
        return (
          <div className="relative">
            {canPut && language !== "bash" && language !== "text" ? (
              <button
                className="absolute right-2 top-2 rounded bg-accent px-2 py-0.5 text-xs text-white"
                onClick={() => setSqlText(text)}
              >
                Put in editor
              </button>
            ) : null}
            <pre>
              <code className={className}>{text}</code>
            </pre>
          </div>
        );
      },
    }),
    [],
  );

  return (
    <div className="flex h-full flex-col bg-background text-foreground">
      <header className="flex items-center justify-between border-b border-border px-4 py-2">
        <div>
          <div className="text-sm font-semibold">Postgres by Example</div>
          <div className="text-xs text-muted">{health}</div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            className="inline-flex items-center gap-1 rounded border border-border px-2 py-1"
            onClick={() => setTheme((value) => (value === "light" ? "dark" : "light"))}
          >
            {theme === "light" ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5 text-warning-text" />}
            {theme === "light" ? "Dark" : "Light"}
          </button>
          <span className="rounded bg-card px-2 py-1">db: {session?.database ?? "postgres"}</span>
          <span className={`rounded px-2 py-1 ${session?.inTransaction ? "bg-danger/20 text-danger" : "bg-card"}`}>
            {session?.aborted ? "transaction aborted" : session?.inTransaction ? "in transaction" : "idle"}
          </span>
          <span className="rounded bg-card px-2 py-1">search_path: {session?.searchPath ?? "…"}</span>
        </div>
      </header>

      {dirty && !dirtyHintDismissed ? (
        <div
          className={`fixed left-1/2 z-20 flex w-[min(36rem,calc(100%-2rem))] -translate-x-1/2 items-start gap-2 rounded border border-warning-text/40 bg-card px-3 py-2 text-sm font-medium text-warning-text shadow ${
            message ? "top-20" : "top-4"
          }`}
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p className="min-w-0 flex-1">
            Database state does not match this lesson's seed. Click Reset lesson to prepare the expected tables.
          </p>
          <button
            className="rounded p-0.5 text-warning-text hover:bg-warning-text/10"
            aria-label="Dismiss dirty state hint"
            onClick={() => setDirtyHintDismissed(true)}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}
      {session?.leftoverSearchPath ? (
        <div className="flex items-center justify-between border-b border-border bg-card px-4 py-2 text-sm">
          <span>search_path is {session.searchPath}. A previous lesson may have changed it.</span>
          <button
            className="rounded border border-border px-2 py-1 text-xs"
            onClick={async () => {
              await api.restoreSearchPath();
              await refreshSession(lessonId);
            }}
          >
            Restore public
          </button>
        </div>
      ) : null}
      {message ? (
        <div className="fixed left-1/2 top-4 z-30 flex w-[min(36rem,calc(100%-2rem))] -translate-x-1/2 items-start gap-2 rounded border border-danger/40 bg-card px-3 py-2 text-sm text-danger shadow">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <p className="min-w-0 flex-1">{message}</p>
          <button
            className="rounded p-0.5 text-danger hover:bg-danger/10"
            aria-label="Dismiss"
            onClick={() => setMessage(null)}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}
      {toast ? (
        <div className="pointer-events-none fixed left-1/2 top-4 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-sm text-foreground shadow">
          <Check className="h-4 w-4 text-ok" />
          {toast}
        </div>
      ) : null}

      <div className={`grid min-h-0 flex-1 ${lessonId === "get-started" ? "grid-cols-[220px_1fr]" : "grid-cols-[220px_minmax(280px,1fr)_minmax(360px,1.1fr)]"}`}>
        <nav className="overflow-auto border-r border-border p-3 text-sm">
          {toc?.sections.map((section) => (
            <div key={section.title} className="mb-3">
              <div className="mb-1 text-xs uppercase tracking-wide text-muted">{section.title}</div>
              {section.items.map((item) => (
                <button
                  key={item.id}
                  className={`mb-0.5 block w-full rounded px-2 py-1 text-left ${
                    item.id === lessonId ? "bg-accent/20 text-accent" : "hover:bg-card"
                  }`}
                  onClick={() => switchLesson(item.id)}
                >
                  {item.number} {item.title}
                </button>
              ))}
            </div>
          ))}
        </nav>

        {lessonId === "get-started" ? (
          <section className="markdown overflow-auto p-6">
            {intro ? (
              <>
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  components={{
                    a: ({ href, children }) => {
                      if (href === "01-first-query.md") {
                        return (
                          <button className="text-accent underline" onClick={() => switchLesson("first-query")}>
                            {children}
                          </button>
                        );
                      }
                      return (
                        <a href={href} target="_blank" rel="noreferrer">
                          {children}
                        </a>
                      );
                    },
                  }}
                >
                  {intro}
                </ReactMarkdown>
                <button
                  className="mt-4 rounded bg-accent px-4 py-2 text-sm text-white"
                  onClick={() => switchLesson("first-query")}
                >
                  Start with First Query
                </button>
              </>
            ) : (
              <p>Loading introduction…</p>
            )}
          </section>
        ) : (
        <>
        <section className="markdown overflow-auto border-r border-border p-4">
          {lesson?.notes?.map((note) => (
            <p key={note} className="mb-2 rounded border border-border bg-card p-2 text-sm">
              {note}
            </p>
          ))}
          {lesson?.twoTabs ? (
            <p className="mb-2 rounded border border-border bg-card p-2 text-sm">
              Open this tutorial in a second browser tab to compare two connections.
            </p>
          ) : null}
          {lesson ? (
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
              {lesson.markdown}
            </ReactMarkdown>
          ) : (
            <p>Loading lesson…</p>
          )}
        </section>

        <section className="flex min-h-0 flex-col">
          <div className="flex flex-wrap gap-2 border-b border-border p-2">
            <button className="inline-flex items-center gap-1 rounded bg-accent px-3 py-1 text-sm text-white" disabled={busy} onClick={() => void runCurrent()}>
              <Play className="h-3.5 w-3.5" />
              Run
            </button>
            <button className="rounded border border-border px-3 py-1 text-sm" disabled={busy} onClick={() => void runSql(sqlText)}>
              Run all
            </button>
            <button className="rounded border border-border px-3 py-1 text-sm" disabled={busy} onClick={() => void runLessonExample()}>
              Run lesson example
            </button>
            <button className="inline-flex items-center gap-1 rounded border border-border px-3 py-1 text-sm" disabled={busy} onClick={() => void resetLesson()}>
              <RotateCcw className="h-3.5 w-3.5" />
              Reset lesson
            </button>
            {lesson?.dump ? (
              <button
                className="rounded border border-border px-3 py-1 text-sm"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    setDump(await api.dump());
                  } catch (err) {
                    setMessage((err as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Dump database
              </button>
            ) : null}
            <span className="self-center text-xs text-muted">Cmd/Ctrl+Enter runs selection or current statement</span>
          </div>
          <div
            className="h-[38%] min-h-[180px] border-b border-border"
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                event.preventDefault();
                void runCurrent();
              }
            }}
          >
            <CodeMirror
              value={sqlText}
              height="100%"
              theme={theme}
              extensions={[sql()]}
              onChange={setSqlText}
              onUpdate={(view) => {
                cursorRef.current = view.state.selection.main.head;
                const { from, to } = view.state.selection.main;
                selectionRef.current = from === to ? "" : view.state.sliceDoc(from, to);
              }}
            />
          </div>
          <div className="min-h-0 flex-1 overflow-auto p-3">
            {dump ? (
              <div className="mb-4 space-y-2">
                <div className="text-sm font-semibold">Objects in public</div>
                <ul className="text-xs text-muted">
                  {dump.objects.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
                <pre className="max-h-48 overflow-auto rounded border border-border bg-card p-2 text-xs">{dump.sql}</pre>
              </div>
            ) : null}
            {results.length === 0 ? (
              <p className="text-sm text-muted">Run a statement to see results.</p>
            ) : (
              results.map((result, index) => <ResultCard key={index} result={result} />)
            )}
          </div>
        </section>
        </>
        )}
      </div>
    </div>
  );
}

function ResultCard({ result }: { result: StatementResult }) {
  const [copyView, setCopyView] = useState<"table" | "csv">("table");
  return (
    <article className="mb-3 rounded border border-border bg-card p-3">
      <div className="mb-2 flex flex-wrap gap-2 text-xs text-muted">
        <span className="font-mono text-foreground">{result.summary}</span>
        {result.command ? <span>{result.command}</span> : null}
        {result.rowCount !== null ? <span>{result.rowCount} rows</span> : null}
        <span>{result.durationMs} ms</span>
        {result.truncated ? <span>truncated to 1000 rows</span> : null}
      </div>
      {result.notices.map((notice, i) => (
        <div key={i} className="mb-1 text-xs text-accent">
          {notice.severity}: {notice.message}
          {notice.detail ? ` — ${notice.detail}` : ""}
          {notice.hint ? ` HINT: ${notice.hint}` : ""}
        </div>
      ))}
      {result.error ? (
        <div className="text-sm text-danger">
          <div>
            {result.error.severity ?? "ERROR"}: {result.error.message}
          </div>
          {result.error.detail ? <div>DETAIL: {result.error.detail}</div> : null}
          {result.error.hint ? <div>HINT: {result.error.hint}</div> : null}
          {result.error.position ? <div>POSITION: {result.error.position}</div> : null}
        </div>
      ) : null}
      {result.explainText ? <ExplainPanel raw={result.explainText} /> : null}
      {result.copyCsv ? (
        <div className="mb-2 flex gap-2 text-xs">
          <button className={`rounded px-2 py-0.5 ${copyView === "table" ? "bg-accent text-white" : "border border-border"}`} onClick={() => setCopyView("table")}>
            Table
          </button>
          <button className={`rounded px-2 py-0.5 ${copyView === "csv" ? "bg-accent text-white" : "border border-border"}`} onClick={() => setCopyView("csv")}>
            CSV
          </button>
        </div>
      ) : null}
      {result.copyCsv && copyView === "csv" ? (
        <pre className="overflow-auto text-xs">{result.copyCsv}</pre>
      ) : result.columns.length > 0 && !result.explainText ? (
        <div className="overflow-auto">
          <table className="min-w-full text-left text-xs">
            <thead>
              <tr>
                {result.columns.map((col) => (
                  <th key={col.name} className="border-b border-border px-2 py-1">
                    <div>{col.name}</div>
                    <div className="font-normal text-muted">{col.type}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, c) => (
                    <td key={c} className="border-b border-border/60 px-2 py-1 font-mono">
                      {cell === null ? <span className="italic text-muted">NULL</span> : String(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </article>
  );
}

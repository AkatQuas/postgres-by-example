import pg from "pg";
import { spawn } from "node:child_process";
import path from "node:path";
import {
  copyToStdoutQuery,
  isCopyFrom,
  isExplain,
  isTransactionRecovery,
  splitSql,
  summarizeSql,
  toCsv,
} from "./sql.ts";
import { lessonById, readSql, type ExpectCheck, type LessonMeta } from "./content.ts";

const ROW_CAP = 1000;
const TIMEOUT_MS = 15_000;
const TUTORIAL_ROLES = ["app_read", "alice", "app_write"];

export type Notice = {
  severity: string;
  message: string;
  detail?: string;
  hint?: string;
};

export type Column = { name: string; type: string };

export type StatementResult = {
  sql: string;
  summary: string;
  command: string | null;
  rowCount: number | null;
  durationMs: number;
  columns: Column[];
  rows: unknown[][];
  truncated: boolean;
  notices: Notice[];
  error: QueryError | null;
  copyCsv?: string;
  explainText?: string;
};

export type QueryError = {
  severity?: string;
  message: string;
  detail?: string;
  hint?: string;
  position?: string;
  code?: string;
};

export type SessionInfo = {
  database: string;
  searchPath: string;
  inTransaction: boolean;
  aborted: boolean;
  state: string;
};

type Session = {
  id: string;
  client: pg.Client;
  pid: number;
  notices: Notice[];
  lastUsed: number;
};

const sessions = new Map<string, Session>();
let typeCache = new Map<number, string>();

function databaseUrl(): string {
  return process.env.DATABASE_URL ?? "postgres://postgres:postgres@127.0.0.1:5432/postgres";
}

export async function adminQuery<T extends pg.QueryResultRow = pg.QueryResultRow>(
  sql: string,
  values?: unknown[],
): Promise<pg.QueryResult<T>> {
  const client = new pg.Client({ connectionString: databaseUrl() });
  await client.connect();
  try {
    return await client.query<T>(sql, values);
  } finally {
    await client.end();
  }
}

export async function checkRuntime(): Promise<{
  serverVersion: string;
  vectorVersion: string;
}> {
  const version = await adminQuery<{ server_version: string }>("SHOW server_version");
  const serverVersion = version.rows[0]?.server_version ?? "";
  if (!serverVersion.startsWith("17.")) {
    throw new Error(`PostgreSQL 17.x required, found ${serverVersion}`);
  }
  await adminQuery("CREATE EXTENSION IF NOT EXISTS vector");
  const ext = await adminQuery<{ extversion: string }>(
    "SELECT extversion FROM pg_extension WHERE extname = 'vector'",
  );
  const vectorVersion = ext.rows[0]?.extversion ?? "";
  const [major, minor] = vectorVersion.split(".").map((part) => Number(part));
  if (!vectorVersion || major < 1) {
    throw new Error(`pgvector 1.0+ required, found ${vectorVersion || "missing"}`);
  }
  void minor;
  return { serverVersion, vectorVersion };
}

async function connectClient(): Promise<pg.Client> {
  const client = new pg.Client({
    connectionString: databaseUrl(),
    statement_timeout: TIMEOUT_MS,
    query_timeout: TIMEOUT_MS,
  });
  await client.connect();
  await client.query("SET statement_timeout = '15s'");
  await client.query("SET idle_in_transaction_session_timeout = '10min'");
  return client;
}

export async function getSession(id: string): Promise<Session> {
  const existing = sessions.get(id);
  if (existing) {
    existing.lastUsed = Date.now();
    return existing;
  }
  const client = await connectClient();
  const pid = (await client.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0].pid;
  const session: Session = { id, client, pid, notices: [], lastUsed: Date.now() };
  client.on("notice", (notice) => {
    session.notices.push({
      severity: notice.severity ?? "NOTICE",
      message: notice.message ?? "",
      detail: notice.detail,
      hint: notice.hint,
    });
  });
  client.on("error", () => {
    sessions.delete(id);
  });
  sessions.set(id, session);
  return session;
}

export async function closeSession(id: string): Promise<void> {
  const session = sessions.get(id);
  if (!session) return;
  sessions.delete(id);
  try {
    await session.client.end();
  } catch {
    // ignore
  }
}

export async function sessionInfo(session: Session): Promise<SessionInfo> {
  const settings = await session.client.query<{
    database: string;
    search_path: string;
  }>(`
    SELECT current_database() AS database,
           current_setting('search_path') AS search_path
  `);
  const activity = await adminQuery<{ state: string }>(
    "SELECT state FROM pg_stat_activity WHERE pid = $1",
    [session.pid],
  );
  const row = settings.rows[0];
  const state = activity.rows[0]?.state ?? "idle";
  return {
    database: row?.database ?? "postgres",
    searchPath: row?.search_path ?? "public",
    inTransaction: state.includes("transaction"),
    aborted: state.includes("aborted"),
    state,
  };
}

export async function otherTransactions(exceptId: string): Promise<string[]> {
  const busy: string[] = [];
  for (const session of sessions.values()) {
    if (session.id === exceptId) continue;
    try {
      const info = await sessionInfo(session);
      if (info.inTransaction) busy.push(session.id);
    } catch {
      // ignore dead sessions
    }
  }
  return busy;
}

async function typeName(oid: number): Promise<string> {
  const cached = typeCache.get(oid);
  if (cached) return cached;
  const result = await adminQuery<{ typname: string }>(
    "SELECT typname FROM pg_type WHERE oid = $1",
    [oid],
  );
  const name = result.rows[0]?.typname ?? String(oid);
  typeCache.set(oid, name);
  return name;
}

function serializeValue(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value)) return `\\x${value.toString("hex")}`;
  if (typeof value === "object") return JSON.stringify(value);
  return value;
}

async function runQuery(session: Session, sql: string): Promise<pg.QueryResult> {
  session.notices = [];
  return session.client.query(sql);
}

export async function executeSql(session: Session, sql: string): Promise<StatementResult[]> {
  const statements = splitSql(sql);
  const results: StatementResult[] = [];
  let aborted = false;
  for (const statement of statements) {
    if (aborted && !isTransactionRecovery(statement)) break;
    const started = Date.now();
    try {
      if (isCopyFrom(statement)) {
        results.push({
          sql: statement,
          summary: summarizeSql(statement),
          command: null,
          rowCount: null,
          durationMs: Date.now() - started,
          columns: [],
          rows: [],
          truncated: false,
          notices: [],
          error: {
            message:
              "COPY FROM and \\copy file import are not available in this tutorial. Use INSERT, or export with COPY ... TO STDOUT.",
          },
        });
        break;
      }

      const copyQuery = copyToStdoutQuery(statement);
      const queryText = copyQuery ?? statement;
      const result = await runQuery(session, queryText);
      const notices = [...session.notices];
      const columns: Column[] = [];
      for (const field of result.fields ?? []) {
        columns.push({ name: field.name, type: await typeName(field.dataTypeID) });
      }
      const rawRows = (result.rows ?? []).map((row) =>
        columns.map((col) => serializeValue((row as Record<string, unknown>)[col.name])),
      );
      const truncated = rawRows.length > ROW_CAP;
      const rows = truncated ? rawRows.slice(0, ROW_CAP) : rawRows;
      const explainText = isExplain(statement)
        ? rows.map((row) => String(row[0] ?? "")).join("\n")
        : undefined;
      results.push({
        sql: statement,
        summary: summarizeSql(statement),
        command: result.command ?? null,
        rowCount: result.rowCount,
        durationMs: Date.now() - started,
        columns,
        rows,
        truncated,
        notices,
        error: null,
        copyCsv: copyQuery ? toCsv(columns.map((c) => c.name), rows) : undefined,
        explainText,
      });
      if (aborted && isTransactionRecovery(statement)) aborted = false;
    } catch (err) {
      const error = err as pg.DatabaseError;
      results.push({
        sql: statement,
        summary: summarizeSql(statement),
        command: null,
        rowCount: null,
        durationMs: Date.now() - started,
        columns: [],
        rows: [],
        truncated: false,
        notices: [...session.notices],
        error: {
          severity: error.severity,
          message: error.message ?? String(err),
          detail: error.detail,
          hint: error.hint,
          position: error.position,
          code: error.code,
        },
      });
      aborted = true;
    }
  }
  return results;
}

async function wipeDatabase(): Promise<void> {
  const client = await connectClient();
  try {
    await client.query("DROP EXTENSION IF EXISTS vector CASCADE");
    await client.query("DROP SCHEMA IF EXISTS app CASCADE");
    await client.query(`
      DO $$
      DECLARE r record;
      BEGIN
        FOR r IN
          SELECT n.nspname, c.relname, c.relkind
          FROM pg_class c
          JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'public'
            AND c.relkind IN ('r', 'v', 'm', 'S', 'f', 'p')
        LOOP
          IF r.relkind = 'v' THEN
            EXECUTE format('DROP VIEW IF EXISTS %I.%I CASCADE', r.nspname, r.relname);
          ELSIF r.relkind = 'm' THEN
            EXECUTE format('DROP MATERIALIZED VIEW IF EXISTS %I.%I CASCADE', r.nspname, r.relname);
          ELSIF r.relkind IN ('r', 'p', 'f') THEN
            EXECUTE format('DROP TABLE IF EXISTS %I.%I CASCADE', r.nspname, r.relname);
          END IF;
        END LOOP;

        FOR r IN
          SELECT n.nspname, c.relname
          FROM pg_class c
          JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'public' AND c.relkind = 'S'
        LOOP
          EXECUTE format('DROP SEQUENCE IF EXISTS %I.%I CASCADE', r.nspname, r.relname);
        END LOOP;

        FOR r IN
          SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS args
          FROM pg_proc p
          JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname = 'public'
        LOOP
          EXECUTE format('DROP FUNCTION IF EXISTS public.%I(%s) CASCADE', r.proname, r.args);
        END LOOP;

        FOR r IN
          SELECT t.typname
          FROM pg_type t
          JOIN pg_namespace n ON n.oid = t.typnamespace
          WHERE n.nspname = 'public' AND t.typtype = 'e'
        LOOP
          EXECUTE format('DROP TYPE IF EXISTS public.%I CASCADE', r.typname);
        END LOOP;
      END
      $$;
    `);
    for (const role of TUTORIAL_ROLES) {
      const exists = await client.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [role]);
      if (exists.rowCount) {
        await client.query(`DROP OWNED BY ${role}`);
        await client.query(`DROP ROLE ${role}`);
      }
    }
    await client.query("CREATE EXTENSION IF NOT EXISTS vector");
    await client.query("SET search_path TO public");
    typeCache = new Map();
  } finally {
    await client.end();
  }
}

async function applySeed(files: string[]): Promise<void> {
  if (files.length === 0) return;
  const client = await connectClient();
  try {
    for (const file of files) {
      const sql = readSql(file);
      for (const statement of splitSql(sql)) {
        await client.query(statement);
      }
    }
  } finally {
    await client.end();
  }
}

export async function resetLesson(lesson: LessonMeta): Promise<void> {
  await wipeDatabase();
  await applySeed(lesson.seed);
}

export async function dirtyReasons(session: Session, lesson: LessonMeta): Promise<string[]> {
  const reasons: string[] = [];
  for (const check of lesson.expect) {
    try {
      const result = await session.client.query(check.sql);
      const value = result.rows[0] ? Object.values(result.rows[0])[0] : null;
      if (check.equals !== undefined && String(value) !== String(check.equals)) {
        reasons.push(`${check.sql} → ${String(value)} (expected ${String(check.equals)})`);
      }
      if (check.min !== undefined && Number(value) < check.min) {
        reasons.push(`${check.sql} → ${String(value)} (expected at least ${check.min})`);
      }
    } catch (err) {
      reasons.push(`${check.sql} failed: ${(err as Error).message}`);
    }
  }
  return reasons;
}

export async function restoreSearchPath(session: Session): Promise<void> {
  await session.client.query("SET search_path TO public");
}

function runDump(command: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const cwd = process.env.CONTENT_ROOT
      ? path.resolve(process.env.CONTENT_ROOT)
      : path.resolve(process.cwd(), "..");
    const child = spawn(command, args, { env: process.env, cwd });
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk) => {
      out += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      err += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve(out);
      else reject(new Error(err || `${command} exited ${code}`));
    });
  });
}

export async function dumpDatabase(): Promise<{ sql: string; objects: string[] }> {
  let sql: string;
  try {
    sql = await runDump("pg_dump", ["--dbname", databaseUrl(), "--format=plain", "--no-owner"]);
  } catch {
    sql = await runDump("docker", [
      "compose",
      "exec",
      "-T",
      "db",
      "pg_dump",
      "-U",
      "postgres",
      "-d",
      "postgres",
      "--format=plain",
      "--no-owner",
    ]);
  }
  const objects = await adminQuery<{ kind: string; name: string }>(`
    SELECT 'table' AS kind, tablename AS name FROM pg_tables WHERE schemaname = 'public'
    UNION ALL
    SELECT 'view', viewname FROM pg_views WHERE schemaname = 'public'
    UNION ALL
    SELECT 'matview', matviewname FROM pg_matviews WHERE schemaname = 'public'
    UNION ALL
    SELECT 'index', indexname FROM pg_indexes WHERE schemaname = 'public'
    ORDER BY 1, 2
  `);
  return {
    sql,
    objects: objects.rows.map((row) => `${row.kind}: ${row.name}`),
  };
}

export function lessonSql(id: string): string {
  return readSql(lessonById(id).sql);
}

export { ROW_CAP, TIMEOUT_MS };
export type { ExpectCheck };

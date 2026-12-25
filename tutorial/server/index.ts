import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  groupedToc,
  lessonById,
  readChapter,
  readIntro,
  readSql,
} from "./content.ts";
import {
  checkRuntime,
  closeSession,
  dirtyReasons,
  dumpDatabase,
  executeSql,
  getSession,
  lessonSql,
  otherTransactions,
  resetLesson,
  restoreSearchPath,
  sessionInfo,
} from "./db.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({ limit: "2mb" }));

function sessionId(req: express.Request): string {
  const header = req.header("x-session-id");
  if (header && header.length >= 8) return header;
  throw new Error("Missing X-Session-Id");
}

app.get("/api/health", async (_req, res) => {
  try {
    const runtime = await checkRuntime();
    res.json({ ok: true, ...runtime });
  } catch (err) {
    res.status(503).json({ ok: false, error: (err as Error).message });
  }
});

app.get("/api/toc", (_req, res) => {
  res.json(groupedToc());
});

app.get("/api/intro", (_req, res) => {
  try {
    res.json({ id: "get-started", title: "Get started", markdown: readIntro() });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.get("/api/lessons/:id", async (req, res) => {
  try {
    const lesson = lessonById(req.params.id);
    res.json({
      ...lesson,
      markdown: readChapter(lesson.chapter),
      source: readSql(lesson.sql),
    });
  } catch (err) {
    res.status(404).json({ error: (err as Error).message });
  }
});

app.get("/api/session", async (req, res) => {
  try {
    const session = await getSession(sessionId(req));
    const info = await sessionInfo(session);
    const lessonId = String(req.query.lessonId ?? "");
    let dirty: string[] = [];
    if (lessonId) {
      dirty = await dirtyReasons(session, lessonById(lessonId));
    }
    const leftoverSearchPath =
      info.searchPath.replace(/\s+/g, "") !== '"$user",public' &&
      info.searchPath.replace(/\s+/g, "") !== "public";
    res.json({ ...info, dirty, leftoverSearchPath });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post("/api/session/restore-search-path", async (req, res) => {
  try {
    const session = await getSession(sessionId(req));
    await restoreSearchPath(session);
    res.json(await sessionInfo(session));
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post("/api/execute", async (req, res) => {
  try {
    const session = await getSession(sessionId(req));
    const sql = String(req.body?.sql ?? "");
    const results = await executeSql(session, sql);
    const info = await sessionInfo(session);
    res.json({ results, session: info });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post("/api/reset", async (req, res) => {
  try {
    const id = sessionId(req);
    const session = await getSession(id);
    const info = await sessionInfo(session);
    if (info.inTransaction) {
      res.status(409).json({
        error: "This tab is in a transaction. COMMIT or ROLLBACK before resetting.",
      });
      return;
    }
    const busy = await otherTransactions(id);
    if (busy.length && !req.body?.force) {
      res.status(409).json({
        error:
          "Another browser tab is in a transaction. Finish that transaction, or reset anyway.",
        otherTransactions: busy.length,
      });
      return;
    }
    const lesson = lessonById(String(req.body?.lessonId ?? ""));
    await resetLesson(lesson);
    await closeSession(id);
    const fresh = await getSession(id);
    res.json({ ok: true, session: await sessionInfo(fresh) });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post("/api/run-lesson", async (req, res) => {
  try {
    const id = sessionId(req);
    const session = await getSession(id);
    const info = await sessionInfo(session);
    if (info.inTransaction) {
      res.status(409).json({
        error: "This tab is in a transaction. COMMIT or ROLLBACK before running the lesson example.",
      });
      return;
    }
    const lesson = lessonById(String(req.body?.lessonId ?? ""));
    await resetLesson(lesson);
    await closeSession(id);
    const fresh = await getSession(id);
    const results = await executeSql(fresh, lessonSql(lesson.id));
    res.json({ results, session: await sessionInfo(fresh), sql: lessonSql(lesson.id) });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.get("/api/dump", async (_req, res) => {
  try {
    res.json(await dumpDatabase());
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post("/api/session/close", async (req, res) => {
  try {
    await closeSession(sessionId(req));
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

const dist = path.resolve(__dirname, "../dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get("*", (_req, res) => {
    res.sendFile(path.join(dist, "index.html"));
  });
}

const port = Number(process.env.PORT ?? 3000);

async function main() {
  const runtime = await checkRuntime();
  console.log(
    `Postgres ${runtime.serverVersion}, pgvector ${runtime.vectorVersion}. Listening on ${port}`,
  );
  app.listen(port, "0.0.0.0");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

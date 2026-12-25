import { loadLessons, readSql } from "../server/content.ts";
import { checkRuntime, executeSql, getSession, resetLesson, closeSession } from "../server/db.ts";

async function main() {
  const runtime = await checkRuntime();
  console.log(`Runtime OK: Postgres ${runtime.serverVersion}, vector ${runtime.vectorVersion}`);
  const lessons = loadLessons();
  let failed = 0;
  for (const lesson of lessons) {
    const sessionId = `verify-${lesson.id}`;
    try {
      await resetLesson(lesson);
      const session = await getSession(sessionId);
      const results = await executeSql(session, readSql(lesson.sql));
      const unrecovered = results.find((item, index) => {
        if (!item.error) return false;
        return !results.slice(index + 1).some((later) => !later.error && /^\s*(ROLLBACK|COMMIT|END)\b/i.test(later.sql));
      });
      if (unrecovered) {
        failed += 1;
        console.error(`FAIL ${lesson.number} ${lesson.id}: ${unrecovered.error?.message}`);
      } else {
        console.log(`OK   ${lesson.number} ${lesson.id} (${results.length} statements)`);
      }
    } catch (err) {
      failed += 1;
      console.error(`FAIL ${lesson.number} ${lesson.id}: ${(err as Error).message}`);
    } finally {
      await closeSession(sessionId);
    }
  }
  if (failed) {
    console.error(`${failed} lesson(s) failed`);
    process.exit(1);
  }
  console.log(`All ${lessons.length} lessons ran after seed`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

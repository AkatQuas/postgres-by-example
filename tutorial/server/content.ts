import fs from "node:fs";
import path from "node:path";
import YAML from "yaml";

export type ExpectCheck = {
  sql: string;
  equals?: string | number | boolean | null;
  min?: number;
};

export type LessonMeta = {
  id: string;
  number: string;
  title: string;
  chapter: string;
  sql: string;
  seed: string[];
  expect: ExpectCheck[];
  notes?: string[];
  dump?: boolean;
  twoTabs?: boolean;
};

export type BookChapter = {
  file: string;
  title: string;
  free?: boolean;
};

export type Book = {
  title: string;
  description: string;
  github?: string;
  authors?: { name: string; url?: string }[];
  chapters: BookChapter[];
};

const ROOT = process.env.CONTENT_ROOT
  ? path.resolve(process.env.CONTENT_ROOT)
  : path.resolve(process.cwd(), "..");

export function contentRoot(): string {
  return ROOT;
}

export function loadBook(): Book {
  return YAML.parse(fs.readFileSync(path.join(ROOT, "book.yaml"), "utf8")) as Book;
}

export function loadLessons(): LessonMeta[] {
  const raw = YAML.parse(fs.readFileSync(path.join(ROOT, "lessons.yaml"), "utf8")) as {
    lessons: LessonMeta[];
  };
  return raw.lessons;
}

export function lessonById(id: string): LessonMeta {
  const lesson = loadLessons().find((item) => item.id === id);
  if (!lesson) throw new Error(`Unknown lesson: ${id}`);
  return lesson;
}

export function readChapter(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

export function readSql(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

export function readIntro(): string {
  return fs.readFileSync(path.join(ROOT, "chapters/00-get-started.md"), "utf8");
}

export function groupedToc() {
  const book = loadBook();
  const lessons = loadLessons();
  const byChapter = new Map(lessons.map((lesson) => [lesson.chapter, lesson]));
  const sections: { title: string; items: { id: string; number: string; title: string }[] }[] = [];
  let current = {
    title: "Getting Started",
    items: [{ id: "get-started", number: "00", title: "Get started" }] as {
      id: string;
      number: string;
      title: string;
    }[],
  };

  const headingFor = new Map<string, string>();
  const readmePath = path.join(ROOT, "README.md");
  if (fs.existsSync(readmePath)) {
    const readme = fs.readFileSync(readmePath, "utf8");
    let heading = "Lessons";
    for (const line of readme.split("\n")) {
      const h = line.match(/^###\s+(.+)/);
      if (h) heading = h[1].trim();
      const link = line.match(/\*\s+\[.+\]\((chapters\/[^)]+)\)/);
      if (link) headingFor.set(link[1], heading);
    }
  }

  for (const chapter of book.chapters) {
    const lesson = byChapter.get(chapter.file);
    if (!lesson) continue;
    const section = headingFor.get(chapter.file) ?? "Lessons";
    if (section !== current.title) {
      if (current.items.length) sections.push(current);
      current = { title: section, items: [] };
    }
    current.items.push({ id: lesson.id, number: lesson.number, title: lesson.title });
  }
  if (current.items.length) sections.push(current);
  return { book, sections, lessons };
}

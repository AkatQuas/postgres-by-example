export function splitSql(input: string): string[] {
  const statements: string[] = [];
  let buf = "";
  let i = 0;
  const n = input.length;

  const push = () => {
    const stmt = buf.trim();
    if (stmt && !isCommentOnly(stmt)) statements.push(stmt);
    buf = "";
  };

  while (i < n) {
    const c = input[i];
    const next = input[i + 1];

    if (c === "-" && next === "-") {
      const end = input.indexOf("\n", i);
      const chunk = end === -1 ? input.slice(i) : input.slice(i, end + 1);
      buf += chunk;
      i += chunk.length;
      continue;
    }

    if (c === "/" && next === "*") {
      const end = input.indexOf("*/", i + 2);
      const chunk = end === -1 ? input.slice(i) : input.slice(i, end + 2);
      buf += chunk;
      i += chunk.length;
      continue;
    }

    if (c === "$") {
      const match = input.slice(i).match(/^\$[A-Za-z0-9_]*\$/);
      if (match) {
        const tag = match[0];
        const end = input.indexOf(tag, i + tag.length);
        const chunk = end === -1 ? input.slice(i) : input.slice(i, end + tag.length);
        buf += chunk;
        i += chunk.length;
        continue;
      }
    }

    if (c === "'" || c === '"') {
      const quote = c;
      buf += c;
      i += 1;
      while (i < n) {
        buf += input[i];
        if (input[i] === quote && input[i + 1] === quote) {
          buf += input[i + 1];
          i += 2;
          continue;
        }
        if (input[i] === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }

    if (c === ";") {
      push();
      i += 1;
      continue;
    }

    buf += c;
    i += 1;
  }

  push();
  return statements;
}

export function statementAt(sql: string, offset: number): string | null {
  const statements = splitSql(sql);
  if (statements.length === 0) return null;
  let cursor = 0;
  for (const stmt of statements) {
    const idx = sql.indexOf(stmt, cursor);
    if (idx === -1) continue;
    const end = idx + stmt.length;
    if (offset >= idx && offset <= end + 1) return stmt;
    cursor = end;
  }
  return statements[statements.length - 1] ?? null;
}

export function isExplain(sql: string): boolean {
  return /^\s*EXPLAIN\b/i.test(stripLeadingComments(sql));
}

export function isTransactionRecovery(sql: string): boolean {
  return /^\s*(ROLLBACK|COMMIT|END)\b/i.test(stripLeadingComments(sql));
}

export function copyToStdoutQuery(sql: string): string | null {
  const text = stripLeadingComments(sql).trim();
  if (!/^\s*COPY\b/i.test(text) || !/\bTO\s+STDOUT\b/i.test(text)) return null;
  const paren = text.match(/^\s*COPY\s*\(([\s\S]+)\)\s+TO\s+STDOUT\b/i);
  if (paren) return paren[1].trim();
  const table = text.match(/^\s*COPY\s+([^\s(]+)\s+TO\s+STDOUT\b/i);
  if (table) return `SELECT * FROM ${table[1]}`;
  return null;
}

export function isCopyFrom(sql: string): boolean {
  const text = stripLeadingComments(sql);
  if (!/^\s*COPY\b/i.test(text) || /\bTO\s+STDOUT\b/i.test(text)) return false;
  return /\bFROM\b/i.test(text);
}

function stripLeadingComments(sql: string): string {
  let s = sql.trim();
  while (true) {
    if (s.startsWith("--")) {
      const nl = s.indexOf("\n");
      s = nl === -1 ? "" : s.slice(nl + 1).trim();
      continue;
    }
    if (s.startsWith("/*")) {
      const end = s.indexOf("*/");
      s = end === -1 ? "" : s.slice(end + 2).trim();
      continue;
    }
    break;
  }
  return s;
}

function isCommentOnly(sql: string): boolean {
  return stripLeadingComments(sql).length === 0;
}

export function summarizeSql(sql: string, max = 140): string {
  const compact = sql.replace(/\s+/g, " ").trim();
  return compact.length > max ? `${compact.slice(0, max - 1)}…` : compact;
}

export function toCsv(columns: string[], rows: unknown[][]): string {
  const escape = (value: unknown) => {
    if (value === null || value === undefined) return "";
    const text = String(value);
    if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
    return text;
  };
  return [columns.map(escape).join(","), ...rows.map((row) => row.map(escape).join(","))].join("\n");
}

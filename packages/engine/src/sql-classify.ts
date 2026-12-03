/**
 * Fail-closed SQL statement classification for the sqlite3 adapter.
 *
 * Order of checks (nothing is executed against the caller's database except a read-only EXPLAIN):
 *  1. Lexer: reject empty input, dot-commands, multi-statement leftovers, ATTACH/DETACH,
 *     transaction control, load_extension / file IO functions, and unparseable WITH prefixes.
 *  2. Keyword + syntactic shape (WHERE present?, PRAGMA allowlist, CREATE form, VACUUM INTO).
 *  3. SQLite's own parser/planner via EXPLAIN opcodes (node:sqlite when available, else the
 *     pinned sqlite3 CLI). A read statement must not write to anything but its own private,
 *     temporary working structures: the plan is analysed with cursor tracking (see `analyzeReadPlan`),
 *     so DISTINCT/ORDER BY, window functions and recursive CTEs, which legitimately write to ephemeral
 *     b-trees, are accepted while any write to a persistent table or index, any write transaction and any
 *     schema/destructive opcode is rejected. Keyword class and opcode evidence must agree.
 *
 * Failures carry a code: SQL_REJECTED means CAPFORGE policy refused the statement (the reason says why and what
 * to do instead); SQL_ERROR means SQLite itself could not prepare it (syntax error, unknown table or column).
 *
 * This is not a security boundary by regex alone. The lexer exists to reject constructs that
 * the SQLite parser would otherwise silently split or that EXPLAIN would not execute safely
 * (multi-statement leftover, `.shell`). See ADR-0012.
 */
import { existsSync } from "node:fs";
import { dirname } from "node:path";
import type { PermissionClass } from "@capforge/capability-spec";
import { defaultExecutionProvider } from "./sandbox/provider.ts";
import type { SandboxRequest, SandboxResult } from "./sandbox.ts";
import { CapforgeError } from "./util.ts";

export type SqlPermissionClass = Extract<
  PermissionClass,
  "read" | "write" | "schema" | "administrative" | "destructive"
>;

export type SqlClassification =
  | { ok: true; class: SqlPermissionClass; keyword: string; opcodes: string[] }
  | { ok: false; code: "SQL_REJECTED" | "SQL_ERROR"; reason: string };

/** Result of asking SQLite for the plan. `sqliteError` marks a refusal by SQLite itself (syntax error, unknown table). */
type PlanResult = { opcodes: string[]; rows: PlanRow[] } | { error: string; sqliteError?: true };

/** One row of `EXPLAIN` output. */
export interface PlanRow {
  opcode: string;
  p1: number;
  p2: number;
}

export interface ClassifySqlOptions {
  /** Absolute path of the target database, if it already exists. Used only for read-only EXPLAIN. */
  databasePath?: string;
  /** Pinned sqlite3 executable, used when node:sqlite is unavailable. */
  executable?: string;
  /** Runs the CLI fallback; defaults to the process's default (sandboxed) execution provider. */
  run?: (req: SandboxRequest) => Promise<SandboxResult>;
}

const MUTATING_OPCODES = new Set([
  "OpenWrite",
  "Insert",
  "Delete",
  "Clear",
  "CreateBtree",
  "ParseSchema",
  "SetCookie",
  "Vacuum",
  "IdxInsert",
  "Destroy",
  "DropTable",
  "DropIndex",
  "DropTrigger",
  "VUpdate",
  "VDestroy",
  "VRename",
  "NewRowid",
  "AutoCommit",
  "Savepoint",
  "LoadAnalysis",
  "Reindex",
]);

/** Destructive / schema opcodes that must not appear on a `write` (INSERT/UPDATE/DELETE-with-WHERE) plan. */
const SCHEMA_OR_DESTROY_OPCODES = new Set([
  "Destroy",
  "DropTable",
  "DropIndex",
  "DropTrigger",
  "Vacuum",
  "CreateBtree",
  "ParseSchema",
  "LoadAnalysis",
]);

const BLOCKED_FUNCTIONS = new Set([
  "load_extension",
  "readfile",
  "writefile",
  "eval",
  "fsdir",
  "lsdir",
  "edit",
  "fts3_tokenizer",
]);

const READ_PRAGMAS = new Set([
  "table_info",
  "table_xinfo",
  "table_list",
  "index_list",
  "index_info",
  "index_xinfo",
  "foreign_key_list",
  "foreign_key_check",
  "database_list",
  "compile_options",
  "function_list",
  "module_list",
  "pragma_list",
  "collation_list",
  "builtin_list",
  "page_count",
  "page_size",
  "encoding",
  "schema_version",
  "user_version",
  "data_version",
  "freelist_count",
  "application_id",
  "journal_mode",
  "query_only",
  "foreign_keys",
  "recursive_triggers",
  "busy_timeout",
  "cache_size",
  "locking_mode",
  "synchronous",
  "integrity_check",
  "quick_check",
  "trusted_schema",
]);

const BLOCKED_LEADERS = new Set([
  "attach",
  "detach",
  "begin",
  "end",
  "commit",
  "rollback",
  "savepoint",
  "release",
  "reindex",
  "analyze",
]);

type TokenKind = "ident" | "string" | "number" | "punct";
interface Token {
  kind: TokenKind;
  value: string;
  raw: string;
}

export function tokenizeSql(sql: string): Token[] | { error: string } {
  const tokens: Token[] = [];
  let i = 0;
  const s = sql;
  const len = s.length;
  const at = (n: number) => s[n] ?? "";
  while (i < len) {
    const c = at(i);
    if (c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\f") {
      i += 1;
      continue;
    }
    if (c === "-" && at(i + 1) === "-") {
      i += 2;
      while (i < len && s[i] !== "\n") i += 1;
      continue;
    }
    if (c === "/" && at(i + 1) === "*") {
      const end = s.indexOf("*/", i + 2);
      if (end < 0) return { error: "unclosed block comment" };
      i = end + 2;
      continue;
    }
    if (c === "'") {
      let raw = "'";
      let value = "";
      i += 1;
      while (i < len) {
        if (s[i] === "'" && at(i + 1) === "'") {
          value += "'";
          raw += "''";
          i += 2;
          continue;
        }
        if (s[i] === "'") {
          raw += "'";
          i += 1;
          tokens.push({ kind: "string", value, raw });
          break;
        }
        value += s[i];
        raw += s[i];
        i += 1;
      }
      if (!tokens.length || tokens.at(-1)?.raw !== raw) return { error: "unclosed string literal" };
      continue;
    }
    if (c === '"' || c === "`" || c === "[") {
      const close = c === "[" ? "]" : c;
      let raw = c;
      let value = "";
      i += 1;
      while (i < len) {
        if (c !== "[" && s[i] === c && at(i + 1) === c) {
          value += c;
          raw += c + c;
          i += 2;
          continue;
        }
        if (s[i] === close) {
          raw += close;
          i += 1;
          tokens.push({ kind: "ident", value, raw });
          break;
        }
        value += s[i];
        raw += s[i];
        i += 1;
      }
      if (!tokens.length || tokens.at(-1)?.raw !== raw) return { error: "unclosed quoted identifier" };
      continue;
    }
    if (c === "X" && at(i + 1) === "'") {
      // blob literal X'...'
      i += 2;
      let raw = "X'";
      while (i < len && s[i] !== "'") {
        raw += s[i];
        i += 1;
      }
      if (s[i] !== "'") return { error: "unclosed blob literal" };
      raw += "'";
      i += 1;
      tokens.push({ kind: "string", value: raw, raw });
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let raw = c;
      i += 1;
      while (i < len && /[A-Za-z0-9_]/.test(at(i))) {
        raw += s[i];
        i += 1;
      }
      tokens.push({ kind: "ident", value: raw.toLowerCase(), raw });
      continue;
    }
    if (c === "." && /[0-9]/.test(at(i + 1) ?? "")) {
      // fall through to number
    }
    if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(at(i + 1) ?? ""))) {
      let raw = c;
      i += 1;
      while (i < len && /[0-9.eE+-]/.test(at(i))) {
        raw += s[i];
        i += 1;
      }
      tokens.push({ kind: "number", value: raw, raw });
      continue;
    }
    tokens.push({ kind: "punct", value: c, raw: c });
    i += 1;
  }
  return tokens;
}

export function splitStatements(sql: string): { statements: string[]; error?: string } {
  const tok = tokenizeSql(sql);
  if ("error" in tok) return { statements: [], error: tok.error };
  if (tok.length === 0) return { statements: [] };
  // Rebuild is hard from tokens because comments were dropped. Walk the original string
  // with a depth counter instead, using the same comment/string rules.
  return splitStatementsFromSource(sql);
}

function splitStatementsFromSource(sql: string): { statements: string[]; error?: string } {
  const statements: string[] = [];
  let i = 0;
  let start = 0;
  let depth = 0;
  const len = sql.length;
  const at = (n: number) => sql[n] ?? "";
  while (i < len) {
    const c = at(i);
    if (c === "-" && sql[i + 1] === "-") {
      i += 2;
      while (i < len && sql[i] !== "\n") i += 1;
      continue;
    }
    if (c === "/" && sql[i + 1] === "*") {
      const end = sql.indexOf("*/", i + 2);
      if (end < 0) return { statements: [], error: "unclosed block comment" };
      i = end + 2;
      continue;
    }
    if (c === "'") {
      i += 1;
      while (i < len) {
        if (sql[i] === "'" && sql[i + 1] === "'") {
          i += 2;
          continue;
        }
        if (sql[i] === "'") {
          i += 1;
          break;
        }
        i += 1;
        if (i >= len) return { statements: [], error: "unclosed string literal" };
      }
      continue;
    }
    if (c === "X" && sql[i + 1] === "'") {
      i += 2;
      while (i < len && sql[i] !== "'") i += 1;
      if (sql[i] !== "'") return { statements: [], error: "unclosed blob literal" };
      i += 1;
      continue;
    }
    if (c === '"' || c === "`") {
      const q = c;
      i += 1;
      while (i < len) {
        if (sql[i] === q && sql[i + 1] === q) {
          i += 2;
          continue;
        }
        if (sql[i] === q) {
          i += 1;
          break;
        }
        i += 1;
        if (i >= len) return { statements: [], error: "unclosed quoted identifier" };
      }
      continue;
    }
    if (c === "[") {
      const end = sql.indexOf("]", i + 1);
      if (end < 0) return { statements: [], error: "unclosed quoted identifier" };
      i = end + 1;
      continue;
    }
    if (c === "(") {
      depth += 1;
      i += 1;
      continue;
    }
    if (c === ")") {
      depth = Math.max(0, depth - 1);
      i += 1;
      continue;
    }
    if (c === ";" && depth === 0) {
      statements.push(sql.slice(start, i));
      i += 1;
      start = i;
      continue;
    }
    i += 1;
  }
  statements.push(sql.slice(start));
  return { statements };
}

/** True when the fragment contains no SQL tokens (only whitespace and comments). */
function isTriviaOnly(fragment: string): boolean {
  const tok = tokenizeSql(fragment);
  return !("error" in tok) && tok.length === 0;
}

/**
 * True when leftover after the first statement is another statement or an empty `;;`.
 * A single trailing semicolon (or trailing comments) is not a second statement.
 */
export function hasMultipleStatements(sql: string): { multiple: boolean; error?: string } {
  const r = splitStatementsFromSource(sql);
  if (r.error) return { multiple: true, error: r.error };
  const segments = r.statements;
  let i = 0;
  while (i < segments.length && isTriviaOnly(segments[i] ?? "")) i += 1;
  if (i >= segments.length) return { multiple: false };
  const rest = segments.slice(i + 1);
  if (rest.length === 0) return { multiple: false };
  if (rest.length === 1 && isTriviaOnly(rest[0] ?? "")) return { multiple: false };
  return { multiple: true };
}

function identEq(tok: Token | undefined, word: string): boolean {
  return tok?.kind === "ident" && tok.value === word.toLowerCase();
}

/**
 * Skip a WITH [RECURSIVE] cte-list and return the index of the main statement's first token.
 * Fail closed (return null) if the shape is not recognized.
 */
function skipWith(tokens: Token[]): number | null {
  if (!identEq(tokens[0], "with")) return 0;
  let i = 1;
  if (identEq(tokens[i], "recursive")) i += 1;
  while (i < tokens.length) {
    if (tokens[i]?.kind !== "ident") return null;
    i += 1;
    if (tokens[i]?.value === "(") {
      const skipped = skipBalanced(tokens, i);
      if (skipped === null) return null;
      i = skipped;
    }
    if (!identEq(tokens[i], "as")) return null;
    i += 1;
    if (identEq(tokens[i], "not")) i += 1;
    if (identEq(tokens[i], "materialized")) i += 1;
    if (tokens[i]?.value !== "(") return null;
    const body = skipBalanced(tokens, i);
    if (body === null) return null;
    i = body;
    if (tokens[i]?.value === ",") {
      i += 1;
      continue;
    }
    return i;
  }
  return null;
}

function skipBalanced(tokens: Token[], openIndex: number): number | null {
  if (tokens[openIndex]?.value !== "(") return null;
  let depth = 0;
  for (let i = openIndex; i < tokens.length; i++) {
    if (tokens[i]?.value === "(") depth += 1;
    else if (tokens[i]?.value === ")") {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }
  return null;
}

function skipQualifiedName(tokens: Token[], i: number): number | null {
  if (tokens[i]?.kind !== "ident") return null;
  i += 1;
  if (tokens[i]?.value === ".") {
    i += 1;
    if (tokens[i]?.kind !== "ident") return null;
    i += 1;
  }
  return i;
}

function hasWhereAfterTable(tokens: Token[], tableIndex: number): boolean | null {
  let i = skipQualifiedName(tokens, tableIndex);
  if (i === null) return null;
  if (identEq(tokens[i], "as") && tokens[i + 1]?.kind === "ident") i += 2;
  if (identEq(tokens[i], "indexed") && identEq(tokens[i + 1], "by") && tokens[i + 2]?.kind === "ident") i += 3;
  else if (identEq(tokens[i], "not") && identEq(tokens[i + 1], "indexed")) i += 2;
  if (identEq(tokens[i], "where")) return true;
  return false;
}

/** Name of the first blocked function called in the statement, if any. */
function blockedFunctionIn(tokens: Token[]): string | null {
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t?.kind === "ident" && BLOCKED_FUNCTIONS.has(t.value) && tokens[i + 1]?.value === "(") return t.value;
  }
  return null;
}

function leadingKeyword(tokens: Token[]): { keyword: string; index: number; explain: boolean } | { error: string } {
  if (tokens.length === 0) return { error: "empty statement" };
  let i = 0;
  let explain = false;
  if (identEq(tokens[0], "explain")) {
    explain = true;
    i = 1;
    if (identEq(tokens[1], "query") && identEq(tokens[2], "plan")) i = 3;
  }
  const afterWith = skipWith(tokens.slice(i));
  if (afterWith === null) return { error: "could not parse WITH prefix (fail closed)" };
  i += afterWith;
  const kw = tokens[i];
  if (kw?.kind !== "ident") return { error: "statement does not start with a keyword" };
  return { keyword: kw.value, index: i, explain };
}

function blockedLeaderReason(keyword: string): string {
  const k = keyword.toUpperCase();
  if (keyword === "attach" || keyword === "detach") {
    return `${k} is not permitted: it would let SQL reach database files other than the one this operation was given`;
  }
  if (keyword === "reindex" || keyword === "analyze") {
    return `${k} is not permitted: it rewrites database internals and is not a read or a plain data change`;
  }
  return `${k} is not permitted: transaction control is not supported because each call runs exactly one statement`;
}

function classifyByKeyword(tokens: Token[], lead: { keyword: string; index: number }): SqlClassification {
  const { keyword, index } = lead;
  if (BLOCKED_LEADERS.has(keyword)) {
    return { ok: false, code: "SQL_REJECTED", reason: blockedLeaderReason(keyword) };
  }
  if (keyword === "pragma") return classifyPragma(tokens, index);
  if (keyword === "select" || keyword === "values") {
    return { ok: true, class: "read", keyword, opcodes: [] };
  }
  if (keyword === "insert" || keyword === "replace") {
    return { ok: true, class: "write", keyword, opcodes: [] };
  }
  if (keyword === "update") {
    // UPDATE [OR action] table SET ... [WHERE ...]
    let i = index + 1;
    if (identEq(tokens[i], "or") && tokens[i + 1]?.kind === "ident") i += 2;
    const where = hasWhereAfterTableForUpdate(tokens, i);
    if (where === null)
      return {
        ok: false,
        code: "SQL_REJECTED",
        reason: "could not parse the UPDATE target to check for a WHERE clause (fail closed)",
      };
    return { ok: true, class: where ? "write" : "destructive", keyword, opcodes: [] };
  }
  if (keyword === "delete") {
    let i = index + 1;
    if (!identEq(tokens[i], "from")) {
      return {
        ok: false,
        code: "SQL_REJECTED",
        reason: "DELETE must be written DELETE FROM <table> [WHERE ...] (fail closed)",
      };
    }
    i += 1;
    const where = hasWhereAfterTable(tokens, i);
    if (where === null)
      return {
        ok: false,
        code: "SQL_REJECTED",
        reason: "could not parse the DELETE target to check for a WHERE clause (fail closed)",
      };
    return { ok: true, class: where ? "write" : "destructive", keyword, opcodes: [] };
  }
  if (keyword === "create") {
    const what = tokens[index + 1]?.value;
    const what2 = tokens[index + 2]?.value;
    // CREATE [TEMP|TEMPORARY] TABLE/INDEX/UNIQUE INDEX/VIEW
    let kind = what;
    let cursor = index + 1;
    if (what === "temp" || what === "temporary") {
      kind = what2;
      cursor = index + 2;
    }
    if (kind === "unique" && tokens[cursor + 1]?.value === "index") {
      return { ok: true, class: "schema", keyword: "create", opcodes: [] };
    }
    if (kind === "table" || kind === "index" || kind === "view") {
      return { ok: true, class: "schema", keyword: "create", opcodes: [] };
    }
    return {
      ok: false,
      code: "SQL_REJECTED",
      reason: `CREATE ${String(kind ?? "").toUpperCase()} is not permitted: only CREATE TABLE, INDEX and VIEW are supported (triggers and virtual tables can run code or load modules)`,
    };
  }
  if (keyword === "alter") {
    return { ok: true, class: "schema", keyword, opcodes: [] };
  }
  if (keyword === "drop") {
    return { ok: true, class: "destructive", keyword, opcodes: [] };
  }
  if (keyword === "vacuum") {
    // VACUUM INTO writes a new file and can overwrite; rejected until destination
    // path confinement is implemented. Plain VACUUM is administrative and not exposed.
    if (identEq(tokens[index + 1], "into")) {
      return {
        ok: false,
        code: "SQL_REJECTED",
        reason:
          "VACUUM INTO is not permitted: it writes a new file and destination path confinement is not implemented",
      };
    }
    return { ok: true, class: "administrative", keyword, opcodes: [] };
  }
  return {
    ok: false,
    code: "SQL_REJECTED",
    reason: `unknown or unsupported statement keyword ${keyword.toUpperCase()} (fail closed; check for a typo); supported: SELECT, VALUES, WITH, EXPLAIN, PRAGMA (read-only forms), INSERT, UPDATE, DELETE, CREATE TABLE/INDEX/VIEW, ALTER, DROP`,
  };
}

function hasWhereAfterTableForUpdate(tokens: Token[], tableIndex: number): boolean | null {
  let i = skipQualifiedName(tokens, tableIndex);
  if (i === null) return null;
  if (identEq(tokens[i], "as") && tokens[i + 1]?.kind === "ident") i += 2;
  if (identEq(tokens[i], "indexed") && identEq(tokens[i + 1], "by") && tokens[i + 2]?.kind === "ident") i += 3;
  else if (identEq(tokens[i], "not") && identEq(tokens[i + 1], "indexed")) i += 2;
  if (!identEq(tokens[i], "set")) return null;
  for (; i < tokens.length; i++) {
    if (identEq(tokens[i], "where")) return true;
  }
  return false;
}

/** Pragmas that take a table/index/limit argument when only reading: `PRAGMA table_info(items)`. */
const ARG_READ_PRAGMAS = new Set([
  "table_info",
  "table_xinfo",
  "table_list",
  "index_list",
  "index_info",
  "index_xinfo",
  "foreign_key_list",
  "foreign_key_check",
  "integrity_check",
  "quick_check",
]);

function classifyPragma(tokens: Token[], index: number): SqlClassification {
  let i = index + 1;
  let nameTok = tokens[i];
  if (nameTok?.kind !== "ident") {
    return { ok: false, code: "SQL_REJECTED", reason: "PRAGMA needs a name, e.g. PRAGMA table_info(items)" };
  }
  // Optional schema qualifier: PRAGMA main.table_info(items)
  if (tokens[i + 1]?.value === ".") {
    i += 2;
    nameTok = tokens[i];
    if (nameTok?.kind !== "ident") {
      return { ok: false, code: "SQL_REJECTED", reason: "PRAGMA name missing after the schema qualifier" };
    }
  }
  const name = nameTok.value;
  const after = tokens[i + 1];
  if (after?.value === "=") {
    return {
      ok: false,
      code: "SQL_REJECTED",
      reason: `PRAGMA ${name} = ... changes database or connection settings, so it is not a read; it is never permitted here`,
    };
  }
  if (!READ_PRAGMAS.has(name)) {
    return {
      ok: false,
      code: "SQL_REJECTED",
      reason: `PRAGMA ${name} is not on the read-only allowlist (fail closed); allowed: ${[...READ_PRAGMAS].join(", ")}`,
    };
  }
  if (after?.value === "(" && !ARG_READ_PRAGMAS.has(name)) {
    return {
      ok: false,
      code: "SQL_REJECTED",
      reason: `PRAGMA ${name}(value) sets the value rather than reading it; use bare PRAGMA ${name} to read`,
    };
  }
  return { ok: true, class: "read", keyword: "pragma", opcodes: [] };
}

function startsWithDotCommand(sql: string): boolean {
  const tok = tokenizeSql(sql);
  if ("error" in tok) {
    // Fall back to a left-trim that ignores comments so we still catch `.shell`.
    const stripped = sql
      .replace(/^\s+/, "")
      .replace(/^--[^\n]*\n/, "")
      .replace(/^\/\*[\s\S]*?\*\//, "")
      .trimStart();
    return stripped.startsWith(".");
  }
  // A leading `.` is a punct token (dot commands are not valid SQL).
  return tok[0]?.kind === "punct" && tok[0].value === ".";
}

function planOf(raw: Array<Record<string, unknown>>): { opcodes: string[]; rows: PlanRow[] } {
  const rows: PlanRow[] = raw.map((r) => ({
    opcode: String(r.opcode),
    p1: Number(r.p1 ?? Number.NaN),
    p2: Number(r.p2 ?? Number.NaN),
  }));
  return { opcodes: rows.map((r) => r.opcode), rows };
}

async function explainOpcodes(sql: string, opts: ClassifySqlOptions): Promise<PlanResult> {
  const dbPath = opts.databasePath && existsSync(opts.databasePath) ? opts.databasePath : ":memory:";
  try {
    const sqlite = await import("node:sqlite");
    const db = new sqlite.DatabaseSync(dbPath, dbPath === ":memory:" ? {} : { readOnly: true });
    try {
      return planOf(db.prepare(sql).all() as Array<Record<string, unknown>>);
    } finally {
      db.close();
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // Missing node:sqlite or experimental flag: fall back to the CLI.
    if (/cannot find module|experimental|not supported/i.test(msg)) {
      return explainOpcodesViaCli(sql, dbPath, opts.executable, opts.run);
    }
    return { error: msg, sqliteError: true };
  }
}

async function explainOpcodesViaCli(
  sql: string,
  dbPath: string,
  executable: string | undefined,
  run: ((req: SandboxRequest) => Promise<SandboxResult>) | undefined,
): Promise<PlanResult> {
  if (!executable) return { error: "sqlite3 executable is required to classify SQL (node:sqlite unavailable)" };
  const runner =
    run ??
    ((req: SandboxRequest) =>
      defaultExecutionProvider().run({
        ...req,
        mounts: dbPath === ":memory:" ? [] : [{ path: dirname(dbPath), writable: false }],
      }));
  let res: SandboxResult;
  try {
    res = await runner({
      executable,
      args: ["-batch", "-bail", "-readonly", "-safe", "-nofollow", "-json", "-cmd", ".explain off", dbPath, sql],
      limits: { timeoutMs: 3_000, maxOutputBytes: 1024 * 1024, maxMemoryBytes: 256 * 1024 * 1024, cpuSeconds: 3 },
    });
  } catch (e) {
    // Sandbox refused: fail closed (not a SQLite error).
    return { error: e instanceof Error ? e.message : String(e) };
  }
  if (res.timedOut) return { error: "EXPLAIN timed out" };
  if (res.exitCode !== 0) {
    return {
      error: (res.stderr || res.stdout).trim().slice(0, 400) || `EXPLAIN exit ${res.exitCode}`,
      sqliteError: true,
    };
  }
  try {
    return planOf(JSON.parse(res.stdout || "[]") as Array<Record<string, unknown>>);
  } catch {
    return { error: "EXPLAIN did not return JSON opcodes" };
  }
}

/**
 * Opcodes that write through a cursor number in p1. They are harmless when that cursor is one of the statement's
 * own temporary structures (see `analyzeReadPlan`) and a violation when it is a persistent table or index.
 */
const CURSOR_WRITE_OPCODES = new Set(["Insert", "IdxInsert", "Delete", "IdxDelete", "NewRowid"]);

/** Opcodes that open a private, temporary b-tree that is discarded with the statement. */
const EPHEMERAL_OPEN_OPCODES = new Set(["OpenEphemeral", "OpenAutoindex"]);

/** Never acceptable in a read plan, regardless of cursor: schema, root-page, file-level or trigger/program ops. */
const ALWAYS_FORBIDDEN_IN_READ = new Set(
  [...MUTATING_OPCODES].filter((o) => !CURSOR_WRITE_OPCODES.has(o)).concat(["Program"]),
);

/**
 * Decide from the EXPLAIN plan whether a statement classified as read is provably read-only.
 *
 * A plan is accepted only when every write-capable opcode targets a cursor that the plan itself opened as an
 * ephemeral b-tree (OpenEphemeral/OpenAutoindex, or OpenDup of one). That is how SQLite implements DISTINCT,
 * ORDER BY on unsorted data, window functions, recursive CTEs and IN-subquery indexes, and none of it touches the
 * database file. Fail closed on anything ambiguous: a cursor number that is also opened by a persistent Open*
 * opcode is not treated as ephemeral; a write transaction (`Transaction` with p2 != 0) is a violation; a schema,
 * root-page, virtual-table-update or trigger opcode is a violation.
 */
export function analyzeReadPlan(rows: PlanRow[]): { violations: string[] } {
  const ephemeral = new Set<number>();
  for (const r of rows) if (EPHEMERAL_OPEN_OPCODES.has(r.opcode)) ephemeral.add(r.p1);
  // OpenDup(p1 = new cursor, p2 = cursor being duplicated): ephemeral only if the original is. Iterate to a fixpoint.
  for (let changed = true; changed; ) {
    changed = false;
    for (const r of rows) {
      if (r.opcode === "OpenDup" && ephemeral.has(r.p2) && !ephemeral.has(r.p1)) {
        ephemeral.add(r.p1);
        changed = true;
      }
    }
  }
  // A cursor number that is also opened as a persistent cursor is ambiguous: do not trust it as ephemeral.
  for (const r of rows) {
    const opensPersistent =
      (r.opcode.startsWith("Open") || r.opcode === "ReopenIdx") &&
      !EPHEMERAL_OPEN_OPCODES.has(r.opcode) &&
      r.opcode !== "OpenPseudo" &&
      !(r.opcode === "OpenDup" && ephemeral.has(r.p2));
    if (opensPersistent) ephemeral.delete(r.p1);
  }
  const violations: string[] = [];
  for (const r of rows) {
    if (ALWAYS_FORBIDDEN_IN_READ.has(r.opcode))
      violations.push(`${r.opcode} (schema, file-level or trigger operation)`);
    else if (CURSOR_WRITE_OPCODES.has(r.opcode) && !ephemeral.has(r.p1)) {
      violations.push(`${r.opcode} on a persistent table or index (cursor ${r.p1})`);
    } else if (r.opcode === "Transaction" && r.p2 !== 0) violations.push("Transaction (requests a write lock)");
  }
  return { violations: [...new Set(violations)] };
}

function crossCheck(keywordClass: SqlPermissionClass, keyword: string, plan: PlanOk): SqlClassification {
  const { opcodes } = plan;
  if (keywordClass === "read") {
    const { violations } = analyzeReadPlan(plan.rows);
    if (violations.length > 0) {
      return {
        ok: false,
        code: "SQL_REJECTED",
        reason:
          `not a read-only statement: SQLite's query plan would modify the database (${violations.join("; ")}). ` +
          "Read operations only accept statements that cannot change data; use a write operation for data changes.",
      };
    }
    return { ok: true, class: "read", keyword, opcodes };
  }
  if (keywordClass === "write") {
    const bad = opcodes.filter((o) => SCHEMA_OR_DESTROY_OPCODES.has(o));
    if (bad.length > 0) {
      return {
        ok: false,
        code: "SQL_REJECTED",
        reason: `this ${keyword.toUpperCase()} looks like a data change but its plan performs schema or destructive work (${[...new Set(bad)].join(", ")}), so it is not allowed as a write`,
      };
    }
    return { ok: true, class: "write", keyword, opcodes };
  }
  // schema / administrative / destructive: keyword is the authority; opcodes are recorded.
  return { ok: true, class: keywordClass, keyword, opcodes };
}

type PlanOk = Extract<PlanResult, { opcodes: string[] }>;

function planFailure(e: { error: string; sqliteError?: true }): SqlClassification {
  return e.sqliteError
    ? { ok: false, code: "SQL_ERROR", reason: `SQLite could not prepare this statement: ${e.error}` }
    : { ok: false, code: "SQL_REJECTED", reason: `could not verify the statement (fail closed): ${e.error}` };
}

export async function classifySql(sql: string, opts: ClassifySqlOptions = {}): Promise<SqlClassification> {
  const reject = (reason: string): SqlClassification => ({ ok: false, code: "SQL_REJECTED", reason });
  if (typeof sql !== "string" || sql.trim() === "") {
    return reject("SQL statement is empty; send exactly one statement");
  }
  if (startsWithDotCommand(sql)) {
    return reject(
      "sqlite3 dot-commands (such as .shell or .read) are shell commands, not SQL, and are never permitted",
    );
  }
  const multi = hasMultipleStatements(sql);
  if (multi.error) return reject(`could not parse the SQL text (fail closed): ${multi.error}`);
  if (multi.multiple) {
    return reject(
      "multiple SQL statements are not permitted: send one statement per call (a trailing semicolon is fine)",
    );
  }
  const tokens = tokenizeSql(sql);
  if ("error" in tokens) return reject(`could not parse the SQL text (fail closed): ${tokens.error}`);
  const blocked = blockedFunctionIn(tokens);
  if (blocked) {
    return reject(
      `SQL function ${blocked}() is blocked: extension loading and file or shell I/O functions can reach outside the database`,
    );
  }
  const lead = leadingKeyword(tokens);
  if ("error" in lead) return reject(`could not classify the statement (fail closed): ${lead.error}`);
  const inner = classifyByKeyword(tokens, lead);
  if (!inner.ok) return inner;
  const planSql = lead.explain ? sql : `EXPLAIN ${sql}`;
  const explained = await explainOpcodes(planSql, opts);
  if ("error" in explained) return planFailure(explained);
  // EXPLAIN / EXPLAIN QUERY PLAN is planning only: the inner plan may list mutating opcodes, but nothing runs.
  if (lead.explain) return { ok: true, class: "read", keyword: lead.keyword, opcodes: explained.opcodes };
  return crossCheck(inner.class, inner.keyword, explained);
}

export function assertAllowedSqlClass(
  classification: SqlClassification,
  allowed: readonly PermissionClass[],
): asserts classification is Extract<SqlClassification, { ok: true }> {
  if (!classification.ok) throw new CapforgeError(classification.code, classification.reason);
  if (!allowed.includes(classification.class)) {
    throw new CapforgeError(
      "SQL_CLASS_DENIED",
      `statement class ${classification.class} is not allowed on this operation (allowed: ${allowed.join(", ")})`,
    );
  }
}

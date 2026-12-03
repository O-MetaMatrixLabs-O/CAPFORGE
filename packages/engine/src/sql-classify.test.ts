import { execFile as execFileCb } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { classifySql, hasMultipleStatements, tokenizeSql } from "./sql-classify.ts";

const execFile = promisify(execFileCb);

async function seed(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "capforge-sql-"));
  const db = join(dir, "demo.db");
  await execFile("sqlite3", [
    "-batch",
    "-bail",
    db,
    "CREATE TABLE items(id INTEGER, name TEXT, qty INTEGER); INSERT INTO items VALUES (1, 'apple', 10);",
  ]);
  return db;
}

describe("SQL lexer and leftover detection", () => {
  it("treats a trailing semicolon as a single statement", () => {
    expect(hasMultipleStatements("SELECT 1;").multiple).toBe(false);
    expect(hasMultipleStatements("SELECT 1").multiple).toBe(false);
  });

  it("detects a second statement even when the first is prepared as a prefix", () => {
    expect(hasMultipleStatements("SELECT 1; SELECT 2").multiple).toBe(true);
    expect(hasMultipleStatements("SELECT 1;;").multiple).toBe(true);
  });

  it("does not treat semicolons inside strings or comments as statement separators", () => {
    expect(hasMultipleStatements("SELECT 'foo;bar'").multiple).toBe(false);
    expect(hasMultipleStatements("SELECT 1 /* ; */").multiple).toBe(false);
    expect(hasMultipleStatements("SELECT 1; -- comment").multiple).toBe(false);
    expect(hasMultipleStatements("SELECT 1 /* ; */ ; SELECT 2").multiple).toBe(true);
  });

  it("tokenizes identifiers case-insensitively and keeps string contents", () => {
    const tok = tokenizeSql("SELECT 'O''Brien' FROM Items");
    expect(tok).not.toHaveProperty("error");
    if ("error" in tok) return;
    expect(tok[0]).toMatchObject({ kind: "ident", value: "select" });
    expect(tok[1]).toMatchObject({ kind: "string", value: "O'Brien" });
  });
});

describe("classifySql against real sqlite3 (fail closed)", () => {
  it("classifies SELECT and read PRAGMA as read, with no mutating opcodes", async () => {
    const db = await seed();
    const select = await classifySql("SELECT name FROM items WHERE id = 1", { databasePath: db });
    expect(select).toMatchObject({ ok: true, class: "read", keyword: "select" });
    if (select.ok) expect(select.opcodes).not.toContain("OpenWrite");
    const pragma = await classifySql("PRAGMA table_info(items)", { databasePath: db });
    expect(pragma).toMatchObject({ ok: true, class: "read", keyword: "pragma" });
  });

  it("classifies INSERT and DELETE-with-WHERE as write, DELETE/UPDATE without WHERE as destructive", async () => {
    const db = await seed();
    expect(await classifySql("INSERT INTO items(name, qty) VALUES ('x', 1)", { databasePath: db })).toMatchObject({
      ok: true,
      class: "write",
    });
    expect(await classifySql("DELETE FROM items WHERE id = 1", { databasePath: db })).toMatchObject({
      ok: true,
      class: "write",
    });
    expect(await classifySql("DELETE FROM items", { databasePath: db })).toMatchObject({
      ok: true,
      class: "destructive",
    });
    expect(await classifySql("UPDATE items SET qty = 0", { databasePath: db })).toMatchObject({
      ok: true,
      class: "destructive",
    });
  });

  it("classifies CREATE as schema and DROP as destructive; rejects VACUUM INTO, ATTACH, and load_extension", async () => {
    const db = await seed();
    expect(await classifySql("CREATE TABLE extras(id INTEGER)", { databasePath: db })).toMatchObject({
      ok: true,
      class: "schema",
    });
    expect(await classifySql("DROP TABLE items", { databasePath: db })).toMatchObject({
      ok: true,
      class: "destructive",
    });
    expect(await classifySql("VACUUM INTO '/tmp/out.db'", { databasePath: db })).toMatchObject({
      ok: false,
      code: "SQL_REJECTED",
    });
    expect(await classifySql("ATTACH ':memory:' AS other", { databasePath: db })).toMatchObject({
      ok: false,
      code: "SQL_REJECTED",
    });
    expect(await classifySql("SELECT load_extension('x')", { databasePath: db })).toMatchObject({
      ok: false,
      code: "SQL_REJECTED",
    });
    expect(await classifySql(".shell id", { databasePath: db })).toMatchObject({ ok: false, code: "SQL_REJECTED" });
    expect(await classifySql("SELECT 1; SELECT 2", { databasePath: db })).toMatchObject({
      ok: false,
      code: "SQL_REJECTED",
    });
    expect(
      await classifySql("CREATE TRIGGER t AFTER INSERT ON items BEGIN SELECT 1; END", { databasePath: db }),
    ).toMatchObject({
      ok: false,
      code: "SQL_REJECTED",
    });
    expect(await classifySql("PRAGMA writable_schema = ON", { databasePath: db })).toMatchObject({
      ok: false,
      code: "SQL_REJECTED",
    });
  });

  it("classifies EXPLAIN of a write as read (planning only) and rejects unknown SQL", async () => {
    const db = await seed();
    expect(
      await classifySql("EXPLAIN INSERT INTO items(name, qty) VALUES ('x', 1)", { databasePath: db }),
    ).toMatchObject({ ok: true, class: "read" });
    expect(await classifySql("REINDEX", { databasePath: db })).toMatchObject({ ok: false, code: "SQL_REJECTED" });
  });
});

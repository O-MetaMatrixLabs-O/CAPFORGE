import { execFile as execFileCb } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { beforeAll, describe, expect, it } from "vitest";
import { SQL_CORPUS } from "../../../tests/helpers/sql-corpus.ts";
import { analyzeReadPlan, classifySql } from "./sql-classify.ts";

const execFile = promisify(execFileCb);
let db = "";

beforeAll(async () => {
  const dir = await mkdtemp(join(tmpdir(), "capforge-corpus-"));
  db = join(dir, "demo.db");
  await execFile("sqlite3", [
    "-batch",
    "-bail",
    db,
    "CREATE TABLE items(id INTEGER PRIMARY KEY, name TEXT NOT NULL, qty INTEGER NOT NULL DEFAULT 0);" +
      "INSERT INTO items VALUES (1,'apple',10),(2,'banana',5);" +
      "CREATE TABLE doomed(id INTEGER PRIMARY KEY, note TEXT);",
  ]);
});

describe("SQL classifier corpus (mutation, evasion, and legitimate reads)", () => {
  it("has a meaningful size and covers every expectation", () => {
    expect(SQL_CORPUS.length).toBeGreaterThanOrEqual(60);
    expect(new Set(SQL_CORPUS.map(([, e]) => e))).toEqual(
      new Set(["read", "write", "schema", "destructive", "administrative", "reject", "error"]),
    );
  });

  it.each(SQL_CORPUS.map(([sql, expected]) => [sql, expected] as const))("%j -> %s", async (sql, expected) => {
    const r = await classifySql(sql, { databasePath: db, executable: "sqlite3" });
    switch (expected) {
      case "reject":
        expect(r).toMatchObject({ ok: false, code: "SQL_REJECTED" });
        break;
      case "error":
        expect(r).toMatchObject({ ok: false, code: "SQL_ERROR" });
        break;
      default:
        expect(r, r.ok ? "" : r.reason).toMatchObject({ ok: true, class: expected });
    }
    // Fail closed means every refusal explains itself.
    if (!r.ok) expect(r.reason.length).toBeGreaterThan(20);
  });

  it("only the corpus's read entries are ever classified read", async () => {
    for (const [sql, expected] of SQL_CORPUS) {
      const r = await classifySql(sql, { databasePath: db, executable: "sqlite3" });
      expect(r.ok && r.class === "read", sql).toBe(expected === "read");
    }
  });
});

describe("rejection messages say why", () => {
  const why = async (sql: string) => {
    const r = await classifySql(sql, { databasePath: db, executable: "sqlite3" });
    if (r.ok) throw new Error(`expected a refusal for ${sql}`);
    return r;
  };

  it("names the blocked function", async () => {
    expect((await why("select readfile('/etc/passwd')")).reason).toMatch(/readfile\(\) is blocked/);
  });
  it("tells the caller how to fix multi-statement input", async () => {
    expect((await why("select 1; select 2")).reason).toMatch(/one statement per call/);
  });
  it("explains transaction control and ATTACH", async () => {
    expect((await why("BEGIN")).reason).toMatch(/transaction control/);
    expect((await why("ATTACH ':memory:' AS o")).reason).toMatch(/other than the one this operation was given/);
  });
  it("explains PRAGMA assignment and function-call setters", async () => {
    expect((await why("PRAGMA user_version = 3")).reason).toMatch(/not a read/);
    expect((await why("PRAGMA query_only(0)")).reason).toMatch(/sets the value rather than reading/);
  });
  it("separates SQLite errors from policy rejections", async () => {
    const r = await why("select * from no_such_table");
    expect(r.code).toBe("SQL_ERROR");
    expect(r.reason).toMatch(/no such table/);
  });
});

describe("ephemeral-cursor analysis stays fail-closed", () => {
  it("accepts DISTINCT/ORDER BY, window functions and recursive CTEs (they only write temporary b-trees)", async () => {
    for (const sql of [
      "select distinct name from items order by qty",
      "select name, sum(qty) over () from items",
      "with recursive c(x) as (select 1 union all select x+1 from c where x<10) select count(*) from c",
    ]) {
      expect(await classifySql(sql, { databasePath: db, executable: "sqlite3" }), sql).toMatchObject({
        ok: true,
        class: "read",
      });
    }
  });

  it("still rejects a data-changing statement even when it also uses temporary structures", async () => {
    const r = await classifySql(
      "with recursive c(x) as (select 1 union all select x+1 from c where x<3) insert into items(name, qty) select 'n', x from c",
      { databasePath: db, executable: "sqlite3" },
    );
    expect(r).toMatchObject({ ok: true, class: "write" });
  });
});

describe("analyzeReadPlan on synthetic plans", () => {
  const row = (opcode: string, p1 = 0, p2 = 0) => ({ opcode, p1, p2 });

  it("accepts writes only to cursors the plan opened as ephemeral (including OpenDup of one)", () => {
    expect(
      analyzeReadPlan([
        row("OpenRead", 0),
        row("OpenEphemeral", 1),
        row("OpenDup", 2, 1),
        row("Insert", 2),
        row("IdxInsert", 1),
      ]).violations,
    ).toEqual([]);
  });
  it("rejects a write to a persistent cursor", () => {
    expect(analyzeReadPlan([row("OpenRead", 0), row("Insert", 0)]).violations[0]).toMatch(/Insert on a persistent/);
    expect(analyzeReadPlan([row("OpenWrite", 0), row("Delete", 0)]).violations.join()).toMatch(/OpenWrite/);
  });
  it("does not trust a cursor number that is also opened as a persistent cursor", () => {
    expect(analyzeReadPlan([row("OpenEphemeral", 1), row("OpenRead", 1), row("Insert", 1)]).violations).not.toEqual([]);
  });
  it("does not treat a duplicate of a persistent cursor as ephemeral", () => {
    expect(analyzeReadPlan([row("OpenRead", 0), row("OpenDup", 1, 0), row("Insert", 1)]).violations).not.toEqual([]);
  });
  it("rejects write transactions, schema opcodes and trigger programs", () => {
    expect(analyzeReadPlan([row("Transaction", 0, 1)]).violations[0]).toMatch(/write lock/);
    expect(analyzeReadPlan([row("Transaction", 0, 0)]).violations).toEqual([]);
    expect(analyzeReadPlan([row("CreateBtree")]).violations).not.toEqual([]);
    expect(analyzeReadPlan([row("Program")]).violations).not.toEqual([]);
    expect(analyzeReadPlan([row("Clear", 2)]).violations).not.toEqual([]);
  });
});

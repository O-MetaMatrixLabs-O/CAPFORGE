/**
 * The SQL corpus through the real sqlite3 harness: every read-classified statement runs, everything else is refused
 * before sqlite3 is invoked, and the database file is byte-identical afterwards (no write ever reached it).
 */

import { existsSync } from "node:fs";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { seedSqliteWorkspace } from "@capforge/adapter-sqlite3";
import { Harness, MemoryAuditLog, Policy, sha256 } from "@capforge/engine";
import { beforeAll, describe, expect, it } from "vitest";
import { SQL_CORPUS } from "../helpers/sql-corpus.ts";
import { forgedSqlite3Package } from "../helpers/sqlite3.ts";

let harness: Harness;
let dbPath = "";
let before = "";

beforeAll(async () => {
  const forged = await forgedSqlite3Package();
  const ws = await mkdtemp(join(tmpdir(), "capforge-corpus-e2e-"));
  dbPath = join(ws, "demo.db");
  await seedSqliteWorkspace(ws); // pristine seed (the forged package's workspace holds validation leftovers)
  before = sha256(await readFile(dbPath));
  harness = new Harness({
    map: forged.map,
    policy: new Policy({ grants: "*", allowedPermissions: ["read"] }),
    audit: new MemoryAuditLog(),
    workspaceDir: ws,
  });
});

const ctx = { principal: "corpus", channel: "internal" as const, approved: false };

describe("SQL corpus end to end (sqlite3.query)", () => {
  it.each(SQL_CORPUS.map(([sql, expected]) => [sql, expected] as const))("%j -> %s", async (sql, expected) => {
    const res = await harness.invoke("sqlite3.query", { database: "demo.db", sql }, ctx);
    if (expected === "read") {
      expect(res.ok, res.ok ? "" : `${res.error.code}: ${res.error.message}`).toBe(true);
    } else {
      expect(res.ok).toBe(false);
      if (!res.ok) {
        const expectedCode =
          expected === "reject" ? "SQL_REJECTED" : expected === "error" ? "SQL_ERROR" : "SQL_CLASS_DENIED";
        expect(res.error.code).toBe(expectedCode);
        expect(res.error.message.length).toBeGreaterThan(15);
      }
    }
    expect(sha256(await readFile(dbPath))).toBe(before); // the database file never changed
  });

  it("returns real data for the formerly rejected read shapes", async () => {
    const run = async (sql: string) => {
      const r = await harness.invoke("sqlite3.query", { database: "demo.db", sql }, ctx);
      if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
      return (r.output as { results: unknown[] }).results;
    };
    expect(await run("select distinct name from items order by qty")).toEqual([{ name: "banana" }, { name: "apple" }]);
    expect(await run("select name, sum(qty) over () as total from items order by id")).toEqual([
      { name: "apple", total: 15 },
      { name: "banana", total: 15 },
    ]);
    expect(
      await run("with recursive c(x) as (select 1 union all select x+1 from c where x<10) select count(*) as n from c"),
    ).toEqual([{ n: 10 }]);
  });

  it("EXPLAIN returns JSON rows instead of failing to parse", async () => {
    const r = await harness.invoke("sqlite3.query", { database: "demo.db", sql: "explain select * from items" }, ctx);
    expect(r.ok, r.ok ? "" : `${r.error.code}: ${r.error.message}`).toBe(true);
    if (r.ok)
      expect((r.output as { results: Array<{ opcode: string }> }).results.some((x) => x.opcode === "Init")).toBe(true);
  });

  it("no corpus statement created a file outside the database", () => {
    expect(existsSync("/tmp/capforge-evil")).toBe(false);
  });
});

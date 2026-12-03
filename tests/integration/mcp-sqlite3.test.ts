/**
 * sqlite3 MCP slice: an external MCP client discovers read operations, cannot see or call
 * destructive operations without a grant and approval token, and can run a destructive
 * statement against a throwaway workspace copy when both are supplied. Every call is audited
 * with redacted argv.
 */
import { copyFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { readAuditLog, verifyAuditChain } from "@capforge/engine";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { afterEach, describe, expect, it } from "vitest";
import { mcpServerEnv } from "../helpers/mcp-env.ts";
import { forgedSqlite3Package } from "../helpers/sqlite3.ts";

const BIN = resolve(import.meta.dirname, "../../packages/bridge-mcp/src/bin/capforge-mcp.ts");
let client: Client | undefined;

async function connect(extraArgs: string[] = [], workspaceDir?: string) {
  const forged = await forgedSqlite3Package();
  const work = await mkdtemp(join(tmpdir(), "capforge-mcp-sqlite3-"));
  const auditPath = join(work, "audit.jsonl");
  const ws = workspaceDir ?? forged.workspaceDir;
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [
      BIN,
      "--package",
      forged.dir,
      "--audit",
      auditPath,
      "--artifacts",
      join(work, "artifacts"),
      "--workspace",
      ws,
      "--principal",
      "test-client",
      ...extraArgs,
    ],
    env: mcpServerEnv(),
    stderr: "ignore",
  });
  client = new Client({ name: "capforge-test-client", version: "0.0.0" });
  await client.connect(transport);
  return { client, auditPath, workspaceDir: ws, pkgDir: forged.dir };
}

afterEach(async () => {
  await client?.close();
  client = undefined;
});

describe("sqlite3 native MCP server over stdio", () => {
  it("lists only granted read-only tools by default", async () => {
    const { client } = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      "sqlite3.list_tables",
      "sqlite3.query",
      "sqlite3.table_info",
      "sqlite3.version",
    ]);
    expect(tools.find((t) => t.name === "sqlite3.query")?.annotations).toMatchObject({
      readOnlyHint: true,
      destructiveHint: false,
    });
  });

  it("invokes a read query against the real sqlite3 CLI and writes a redacted audit record", async () => {
    const { client, auditPath } = await connect();
    const res = await client.callTool({
      name: "sqlite3.query",
      arguments: { database: "demo.db", sql: "SELECT name, qty FROM items WHERE id = 1" },
    });
    expect(res.isError).toBeFalsy();
    expect(res.structuredContent).toEqual({ results: [{ name: "apple", qty: 10 }] });
    const records = await readAuditLog(auditPath);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      channel: "mcp",
      principal: "test-client",
      operationId: "sqlite3.query",
      decision: "allowed",
      outcome: { ok: true },
    });
    const argv = records[0]?.argv ?? [];
    expect(argv.some((a) => a.includes("SELECT name"))).toBe(false);
    expect(argv.join(" ")).toMatch(/<input:sql sha256:/);
    expect(verifyAuditChain(records).valid).toBe(true);
  });

  it("hides destructive operations and denies a direct call without a grant", async () => {
    const { client, auditPath } = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).not.toContain("sqlite3.destructive");
    const res = await client
      .callTool({ name: "sqlite3.destructive", arguments: { database: "demo.db", sql: "DROP TABLE doomed" } })
      .then((r) => ({ isError: r.isError, thrown: false, body: r }))
      .catch(() => ({ isError: true, thrown: true, body: undefined }));
    expect(res.isError).toBe(true);
    const records = await readAuditLog(auditPath).catch(() => []);
    if (records.length > 0) {
      expect(["NOT_GRANTED", "PERMISSION_CLASS_DENIED", "UNKNOWN_OPERATION"]).toContain(records[0]?.outcome?.errorCode);
    }
  });

  it("runs an approved destructive statement on a throwaway database copy", async () => {
    const forged = await forgedSqlite3Package();
    const work = await mkdtemp(join(tmpdir(), "capforge-mcp-sqlite3-destr-"));
    const copy = join(work, "demo.db");
    await copyFile(join(forged.workspaceDir, "demo.db"), copy);
    const { client, auditPath } = await connect(
      ["--grant", "sqlite3.destructive", "--allow", "destructive", "--approve", "sqlite3.destructive"],
      work,
    );
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual(["sqlite3.destructive"]);
    const dropped = await client.callTool({
      name: "sqlite3.destructive",
      arguments: { database: "demo.db", sql: "DROP TABLE doomed" },
    });
    expect(dropped.isError).toBeFalsy();
    expect(dropped.structuredContent).toMatchObject({ ok: true });
    const records = await readAuditLog(auditPath);
    expect(records[0]).toMatchObject({
      permissions: ["destructive"],
      reason: "granted; operator pre-approved",
      outcome: { ok: true },
    });
    expect(verifyAuditChain(records).valid).toBe(true);
    // The original forged workspace copy must be untouched.
    const { execFile } = await import("node:child_process");
    const { promisify } = await import("node:util");
    const exec = promisify(execFile);
    const { stdout } = await exec("sqlite3", [
      "-batch",
      join(forged.workspaceDir, "demo.db"),
      "SELECT name FROM sqlite_schema WHERE name = 'doomed'",
    ]);
    expect(stdout.trim()).toBe("doomed");
  });
});

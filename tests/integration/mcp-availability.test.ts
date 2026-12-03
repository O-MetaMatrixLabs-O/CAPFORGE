/**
 * MCP must not offer tools that can never succeed as configured: approval-gated operations that are not
 * pre-approved, and operations that need a workspace when none is configured. In-process (no subprocess) so the
 * bridge code is exercised directly.
 */
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCapabilityMcpServer, withheldOperations } from "@capforge/bridge-mcp";
import type { PermissionClass } from "@capforge/capability-spec";
import { Harness, JsonlAuditLog, Policy } from "@capforge/engine";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { afterEach, describe, expect, it } from "vitest";
import { forgedSqlite3Package } from "../helpers/sqlite3.ts";

let client: Client | undefined;
afterEach(async () => {
  await client?.close();
  client = undefined;
});

async function serve(opts: {
  grants: "*" | string[];
  allow: PermissionClass[];
  approve?: string[];
  workspace?: boolean;
}) {
  const forged = await forgedSqlite3Package();
  const work = await mkdtemp(join(tmpdir(), "capforge-mcp-avail-"));
  const harness = new Harness({
    map: forged.map,
    policy: new Policy({ grants: opts.grants, allowedPermissions: opts.allow, preApproved: opts.approve ?? [] }),
    audit: new JsonlAuditLog(join(work, "audit.jsonl")),
    artifactDir: join(work, "artifacts"),
    ...(opts.workspace === false ? {} : { workspaceDir: forged.workspaceDir }),
  });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createCapabilityMcpServer({ harness, principal: "test" }).connect(b);
  client = new Client({ name: "t", version: "0" });
  await client.connect(a);
  const { tools } = await client.listTools();
  return { harness, tools: tools.map((t) => t.name).sort(), client };
}

const READ_TOOLS = ["sqlite3.list_tables", "sqlite3.query", "sqlite3.table_info", "sqlite3.version"];

describe("MCP tool list only offers tools that can succeed", () => {
  it("--grant '*' with write classes allowed but nothing pre-approved offers no approval-gated tool", async () => {
    const { tools, harness } = await serve({
      grants: "*",
      allow: ["read", "write", "schema", "destructive"],
    });
    expect(tools).toEqual(READ_TOOLS);
    const withheld = withheldOperations(harness).map((w) => w.id);
    expect(withheld).toEqual(
      expect.arrayContaining(["sqlite3.execute", "sqlite3.schema_change", "sqlite3.destructive"]),
    );
    expect(client?.getInstructions()).toMatch(/sqlite3\.execute .*--approve sqlite3\.execute/);
  });

  it("a pre-approved gated operation is offered, and works", async () => {
    const { tools, client } = await serve({
      grants: "*",
      allow: ["read", "write"],
      approve: ["sqlite3.execute"],
    });
    expect(tools).toEqual([...READ_TOOLS, "sqlite3.execute"].sort());
    const res = await client.callTool({
      name: "sqlite3.execute",
      arguments: { database: "demo.db", sql: "UPDATE items SET qty = qty WHERE id = 1" },
    });
    expect(res.isError).toBeFalsy();
  });

  it("without a workspace, operations that need one are not offered (and the reason is stated)", async () => {
    const { tools, harness } = await serve({ grants: "*", allow: ["read"], workspace: false });
    expect(tools).toEqual(["sqlite3.version"]);
    expect(withheldOperations(harness).find((w) => w.id === "sqlite3.query")?.reason).toMatch(/--workspace/);
    expect(client?.getInstructions()).toMatch(/sqlite3\.query .*--workspace/);
  });

  it("every offered tool is callable: none ends in APPROVAL_REQUIRED or WORKSPACE_REQUIRED", async () => {
    const { harness } = await serve({ grants: "*", allow: ["read", "write", "schema", "destructive"] });
    for (const op of harness.usableOperations()) {
      expect(harness.unavailable(op)).toBeNull();
    }
    const res = await client?.callTool({ name: "sqlite3.version", arguments: {} });
    expect(res?.isError).toBeFalsy();
  });

  it("the capability-map resource lists only the offered operations", async () => {
    const { client } = await serve({ grants: "*", allow: ["read", "write"] });
    const r = await client.readResource({ uri: "capforge://capability-map" });
    const map = JSON.parse((r.contents[0] as { text: string }).text);
    expect(map.operations.map((o: { id: string }) => o.id).sort()).toEqual(READ_TOOLS);
  });
});

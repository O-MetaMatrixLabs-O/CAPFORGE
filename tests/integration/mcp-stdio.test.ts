/**
 * First-milestone acceptance test: an external MCP client (official SDK, separate OS process over stdio)
 * discovers and invokes an authorized CAPFORGE operation backed by the real jq binary, cannot see or call
 * ungranted operations, and every call produces a verifiable audit record.
 */
import { existsSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { readAuditLog, verifyAuditChain } from "@capforge/engine";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { afterEach, describe, expect, it } from "vitest";
import { forgedJqPackage } from "../helpers/jq.ts";
import { mcpServerEnv } from "../helpers/mcp-env.ts";

const BIN = resolve(import.meta.dirname, "../../packages/bridge-mcp/src/bin/capforge-mcp.ts");
let client: Client | undefined;

async function connect(extraArgs: string[] = []) {
  const { dir } = await forgedJqPackage();
  const work = await mkdtemp(join(tmpdir(), "capforge-mcp-"));
  const auditPath = join(work, "audit.jsonl");
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [
      BIN,
      "--package",
      dir,
      "--audit",
      auditPath,
      "--artifacts",
      join(work, "artifacts"),
      "--principal",
      "test-client",
      ...extraArgs,
    ],
    env: mcpServerEnv(),
    stderr: "ignore",
  });
  client = new Client({ name: "capforge-test-client", version: "0.0.0" });
  await client.connect(transport);
  return { client, auditPath };
}

afterEach(async () => {
  await client?.close();
  client = undefined;
});

describe("native MCP server over stdio", () => {
  it("lists only granted, read-only tools with schemas and annotations", async () => {
    const { client } = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["jq.eval", "jq.validate_json", "jq.version"]);
    const evalTool = tools.find((t) => t.name === "jq.eval");
    expect(evalTool?.inputSchema).toMatchObject({ type: "object", required: ["filter"] });
    expect(evalTool?.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
  });

  it("invokes jq.eval through the shared harness and writes an audit record", async () => {
    const { client, auditPath } = await connect();
    const res = await client.callTool({
      name: "jq.eval",
      arguments: { filter: "map(.n) | add", input: [{ n: 1 }, { n: 41 }] },
    });
    expect(res.isError).toBeFalsy();
    expect(res.structuredContent).toEqual({ results: [42] });
    const records = await readAuditLog(auditPath);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      channel: "mcp",
      principal: "test-client",
      operationId: "jq.eval",
      decision: "allowed",
      outcome: { ok: true },
    });
    expect(verifyAuditChain(records).valid).toBe(true);
  });

  it("returns tool errors (not crashes) for jq failures and audits them", async () => {
    const { client, auditPath } = await connect();
    const res = await client.callTool({ name: "jq.eval", arguments: { filter: ".[", input: {} } });
    expect(res.isError).toBe(true);
    expect(JSON.stringify(res.content)).toContain("PROCESS_FAILED");
    expect((await readAuditLog(auditPath))[0]?.outcome?.errorCode).toBe("PROCESS_FAILED");
  });

  it("does not expose ungranted write operations", async () => {
    const { client } = await connect();
    const res = await client
      .callTool({ name: "jq.eval_to_artifact", arguments: { filter: ".", artifactName: "x.json" } })
      .then((r) => ({ isError: r.isError, thrown: false }))
      .catch(() => ({ isError: true, thrown: true }));
    expect(res.isError).toBe(true);
  });

  it("exposes a write operation only when the operator grants, allows and pre-approves it", async () => {
    const { client, auditPath } = await connect([
      "--grant",
      "jq.eval_to_artifact",
      "--allow",
      "read,write",
      "--approve",
      "jq.eval_to_artifact",
    ]);
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual(["jq.eval_to_artifact"]);
    const res = await client.callTool({
      name: "jq.eval_to_artifact",
      arguments: { filter: ".x", input: { x: 7 }, artifactName: "seven.json" },
    });
    expect(res.structuredContent).toMatchObject({ results: [7], artifact: { name: "seven.json" } });
    expect((await readAuditLog(auditPath))[0]).toMatchObject({
      permissions: ["write"],
      reason: "granted; operator pre-approved",
    });
  });

  it("serves the capability map as an MCP resource restricted to visible operations", async () => {
    const { client } = await connect();
    const { contents } = await client.readResource({ uri: "capforge://capability-map" });
    const first = contents[0];
    const map = JSON.parse(first && "text" in first ? first.text : "{}");
    expect(map.target.name).toBe("jq");
    expect(map.operations.map((o: { id: string }) => o.id)).not.toContain("jq.eval_to_artifact");
  });
});

describe("default state location", () => {
  it("writes the audit log under an absolute state home, not the working directory", async () => {
    const { dir } = await forgedJqPackage();
    const home = await mkdtemp(join(tmpdir(), "capforge-home-"));
    const elsewhere = await mkdtemp(join(tmpdir(), "capforge-cwd-"));
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [BIN, "--package", dir],
      cwd: elsewhere,
      env: mcpServerEnv({ CAPFORGE_HOME: home }),
      stderr: "ignore",
    });
    client = new Client({ name: "capforge-test-client", version: "0.0.0" });
    await client.connect(transport);
    const res = await client.callTool({ name: "jq.version", arguments: {} });
    expect(res.isError).toBeFalsy();
    const records = await readAuditLog(join(home, "audit", "mcp.jsonl"));
    expect(records).toHaveLength(1);
    expect(verifyAuditChain(records).valid).toBe(true);
    expect(existsSync(join(elsewhere, ".capforge"))).toBe(false);
  });
});

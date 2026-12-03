import { appendFile, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { JsonlAuditLog } from "@capforge/engine";
import { describe, expect, it } from "vitest";
import { buildApp } from "./app.ts";
import { buildAuditView } from "./audit-view.ts";

const entry = (op: string) => ({
  principal: "test",
  channel: "mcp" as const,
  operationId: op,
  permissions: ["read" as const],
  decision: "allowed" as const,
  approved: false,
  inputSha256: "a".repeat(64),
  target: { name: "jq" },
});

async function home() {
  return mkdtemp(join(tmpdir(), "capforge-dash-"));
}

describe("audit view for the dashboard", () => {
  it("is empty and valid when no log exists", async () => {
    const dir = join(await home(), "audit");
    const v = await buildAuditView(dir, 50);
    expect(v.total).toBe(0);
    expect(v.chain).toEqual({ valid: true });
    expect(v.sources.map((s) => [s.name, s.exists])).toEqual([
      ["rest", false],
      ["mcp", false],
    ]);
  });

  it("merges the REST and MCP logs newest first and tags each record with its source", async () => {
    const dir = join(await home(), "audit");
    const rest = new JsonlAuditLog(join(dir, "rest.jsonl"));
    const mcp = new JsonlAuditLog(join(dir, "mcp.jsonl"));
    await rest.append({ ...entry("jq.version"), channel: "rest" });
    await new Promise((r) => setTimeout(r, 5));
    await mcp.append(entry("jq.eval"));
    const v = await buildAuditView(dir, 50);
    expect(v.total).toBe(2);
    expect(v.records.map((r) => [r.source, r.operationId])).toEqual([
      ["mcp", "jq.eval"],
      ["rest", "jq.version"],
    ]);
    expect(v.chain.valid).toBe(true);
  });

  it("limits the records but not the totals", async () => {
    const dir = join(await home(), "audit");
    const mcp = new JsonlAuditLog(join(dir, "mcp.jsonl"));
    for (let i = 0; i < 5; i++) await mcp.append(entry(`jq.op${i}`));
    const v = await buildAuditView(dir, 2);
    expect(v.total).toBe(5);
    expect(v.records).toHaveLength(2);
  });

  it("reports a tampered log as broken, with the log and position, never as fine", async () => {
    const dir = join(await home(), "audit");
    const mcp = new JsonlAuditLog(join(dir, "mcp.jsonl"));
    for (let i = 0; i < 3; i++) await mcp.append(entry(`jq.op${i}`));
    const text = await readFile(join(dir, "mcp.jsonl"), "utf8");
    await writeFile(join(dir, "mcp.jsonl"), text.replace("jq.op1", "jq.opX"));
    const v = await buildAuditView(dir, 50);
    expect(v.chain).toEqual({ valid: false, brokenAt: 1, source: "mcp" });
    expect(v.sources.find((s) => s.name === "mcp")?.chain.valid).toBe(false);
  });

  it("reports an unreadable log as an error instead of treating it as empty", async () => {
    const dir = join(await home(), "audit");
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, "rest.jsonl"), "this is not json\n");
    const v = await buildAuditView(dir, 50);
    const rest = v.sources.find((s) => s.name === "rest");
    expect(rest?.exists).toBe(true);
    expect(rest?.error).toBeTruthy();
    expect(v.chain.valid).toBe(false);
    expect(v.chain.source).toBe("rest");
  });
});

describe("dashboard endpoints", () => {
  it("/api/health says what the sandbox is, /api/environment lists read-only checks", async () => {
    const app = await buildApp({ home: await home(), restAllowedPermissions: ["read"] });
    const health = (await app.inject({ method: "GET", url: "/api/health" })).json();
    expect(health.sandbox).toEqual(
      expect.objectContaining({ mode: expect.stringMatching(/required|off/), detail: expect.any(String) }),
    );
    const env = (await app.inject({ method: "GET", url: "/api/environment" })).json();
    expect(env.checks.map((c: { id: string }) => c.id)).toEqual(
      expect.arrayContaining(["node", "sandbox", "state", "target:jq", "target:sqlite3"]),
    );
    expect(env.node).toBe(process.versions.node);
    await app.close();
  });

  it("/api/packages/:name returns operations, integrity digests, versions and honours ?version", async () => {
    const app = await buildApp({ home: await home(), restAllowedPermissions: ["read"] });
    const t = (await app.inject({ method: "POST", url: "/api/targets", payload: { adapter: "jq" } })).json();
    await app.inject({ method: "POST", url: `/api/targets/${t.id}/package` });
    await app.inject({ method: "POST", url: `/api/targets/${t.id}/package` });
    const latest = (await app.inject({ method: "GET", url: "/api/packages/jq-capabilities" })).json();
    expect(latest.manifest.metadata.version).toBe("0.1.1");
    expect(latest.versions.map((v: { version: string }) => v.version).sort()).toEqual(["0.1.0", "0.1.1"]);
    expect(latest.integrity.verified).toBe(true);
    expect(Object.keys(latest.integrity.files)).toContain("manifest.yaml");
    expect(latest.capabilityMap.operations.length).toBeGreaterThan(0);
    const old = (await app.inject({ method: "GET", url: "/api/packages/jq-capabilities?version=0.1.0" })).json();
    expect(old.manifest.metadata.version).toBe("0.1.0");
    const missing = await app.inject({ method: "GET", url: "/api/packages/jq-capabilities?version=9.9.9" });
    expect(missing.statusCode).toBe(404);
    await app.close();
  }, 60_000);

  it("/api/audit shows a corrupted log honestly", async () => {
    const h = await home();
    const app = await buildApp({ home: h, restAllowedPermissions: ["read"] });
    await mkdir(join(h, "audit"), { recursive: true });
    await appendFile(join(h, "audit", "rest.jsonl"), "garbage\n");
    const a = (await app.inject({ method: "GET", url: "/api/audit" })).json();
    expect(a.chain.valid).toBe(false);
    expect(a.sources.find((s: { name: string }) => s.name === "rest").error).toBeTruthy();
    await app.close();
  });
});

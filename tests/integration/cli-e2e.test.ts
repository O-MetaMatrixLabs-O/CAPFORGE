/**
 * The CLI end to end against real jq and sqlite3: forge, list, inspect, mcp-config, and a real MCP client that launches
 * exactly the command the generated config contains. Also runs `capforge demo` twice (idempotence).
 * On Windows/macOS run with CAPFORGE_SANDBOX=off (no sandbox exists there); CI does so on windows-latest.
 */
import { existsSync } from "node:fs";
import { cp, readFile } from "node:fs/promises";
import { join } from "node:path";
import { main } from "@capforge/cli";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { beforeAll, describe, expect, it } from "vitest";
import { capture, tmpHome } from "../../apps/cli/src/test-helpers.ts";

let home = "";
beforeAll(async () => {
  home = await tmpHome("capforge-cli-e2e-");
});

const run = async (args: string[]) => {
  const c = capture();
  const code = await main(args, c.ctx);
  return { code, out: c.out(), err: c.err() };
};

describe("capforge CLI end to end", () => {
  it("forge jq validates against the real binary and installs; a second forge reuses the package", async () => {
    const first = await run(["forge", "jq", "--json", "--home", home]);
    expect(first.code, first.err).toBe(0);
    const s = JSON.parse(first.out);
    expect(s.package.name).toBe("jq-capabilities");
    expect(s.validation.passed).toBe(s.validation.total);
    expect(s.reused).toBe(false);
    expect(s.operations.map((o: { id: string }) => o.id)).toContain("jq.eval");
    const second = await run(["forge", "jq", "--json", "--home", home]);
    const s2 = JSON.parse(second.out);
    expect(s2.reused).toBe(true);
    expect(s2.package.version).toBe(s.package.version);
    const forced = await run(["forge", "jq", "--json", "--force", "--home", home]);
    expect(JSON.parse(forced.out).package.version).not.toBe(s.package.version);
  });

  it("forge sqlite3 seeds a workspace; list and inspect show both packages", async () => {
    const f = await run(["forge", "sqlite3", "--json", "--home", home]);
    expect(f.code, f.err).toBe(0);
    const s = JSON.parse(f.out);
    expect(existsSync(s.workspace)).toBe(true);
    const list = await run(["list", "--json", "--home", home]);
    const names = JSON.parse(list.out).map((e: { name: string }) => e.name);
    expect(names).toEqual(expect.arrayContaining(["jq-capabilities", "sqlite3-capabilities"]));
    const human = await run(["list", "--home", home]);
    expect(human.out).toContain("sqlite3-capabilities");
    const inspect = await run(["inspect", "sqlite3-capabilities", "--home", home]);
    expect(inspect.code, inspect.err).toBe(0);
    expect(inspect.out).toContain("sqlite3.query");
    expect(inspect.out).toContain("needs approval");
    expect(inspect.out).toContain("all files match checksums.json");
    const byVersion = await run(["inspect", `sqlite3-capabilities@${s.package.version}`, "--json", "--home", home]);
    expect(JSON.parse(byVersion.out).manifest.metadata.name).toBe("sqlite3-capabilities");
  });

  it("the config printed by mcp-config launches a working server for a real MCP client", async () => {
    const noSandbox = process.env.CAPFORGE_SANDBOX === "off";
    const r = await run(["mcp-config", "sqlite3-capabilities", "--home", home, ...(noSandbox ? ["--no-sandbox"] : [])]);
    expect(r.code, r.err).toBe(0);
    const config = JSON.parse(r.out); // stdout is only JSON
    const server = config.mcpServers["capforge-sqlite3"];
    expect(server.command).toBe(process.execPath);
    const client = new Client({ name: "cli-e2e", version: "0" });
    await client.connect(new StdioClientTransport({ command: server.command, args: server.args, stderr: "pipe" }));
    try {
      const tools = (await client.listTools()).tools.map((t) => t.name);
      expect(tools).toContain("sqlite3.query");
      expect(tools).not.toContain("sqlite3.execute");
      const res = await client.callTool({
        name: "sqlite3.query",
        arguments: { database: "demo.db", sql: "SELECT name FROM items ORDER BY id" },
      });
      expect(JSON.stringify(res.structuredContent)).toContain("apple");
    } finally {
      await client.close();
    }
  });

  it("serve refuses to start without a usable sandbox instead of failing later (Linux, bwrap missing)", async () => {
    if (process.platform !== "linux" || process.env.CAPFORGE_SANDBOX === "off") return;
    const saved = process.env.CAPFORGE_BWRAP;
    process.env.CAPFORGE_BWRAP = "/nonexistent/bwrap";
    try {
      const r = await run(["serve", "jq-capabilities", "--home", home]);
      expect(r.code).toBe(3);
      expect(r.err).toContain("SANDBOX_UNAVAILABLE");
      expect(r.err).toContain("apt install bubblewrap");
    } finally {
      if (saved === undefined) delete process.env.CAPFORGE_BWRAP;
      else process.env.CAPFORGE_BWRAP = saved;
    }
  });

  it("a package survives moving the registry directory (portable index paths)", async () => {
    const moved = await tmpHome("capforge-cli-moved-");
    await cp(join(home, "registry"), join(moved, "registry"), { recursive: true });
    const index = JSON.parse(await readFile(join(moved, "registry", "index.json"), "utf8"));
    for (const e of index.entries) expect(e.path).toMatch(/^packages\/[a-z0-9-]+\/\d+\.\d+\.\d+$/); // relative, forward slashes
    const r = await run(["inspect", "jq-capabilities", "--json", "--home", moved]);
    expect(r.code, r.err).toBe(0);
    expect(JSON.parse(r.out).dir.startsWith(moved)).toBe(true);
  });

  it("demo runs jq and sqlite3 end to end, passes every check, and is idempotent", async () => {
    const out = join(await tmpHome("capforge-cli-demo-"), "demo");
    const a = await run(["demo", "--json", "--out", out]);
    expect(a.code, a.err + a.out).toBe(0);
    const first = JSON.parse(a.out);
    expect(first.ok).toBe(true);
    expect(first.checks.length).toBeGreaterThanOrEqual(10);
    expect(first.checks.every((c: { ok: boolean }) => c.ok)).toBe(true);
    expect(first.packages.map((p: { name: string }) => p.name)).toEqual(["jq-capabilities", "sqlite3-capabilities"]);
    expect(first.audit.chainValid).toBe(true);
    const b = await run(["demo", "--json", "--out", out]);
    expect(b.code, b.err + b.out).toBe(0);
    expect(JSON.parse(b.out).audit.records).toBe(first.audit.records); // recreated, not appended
  });
});

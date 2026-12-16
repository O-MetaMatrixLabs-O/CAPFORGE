import { existsSync } from "node:fs";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { readAuditLog, verifyAuditChain } from "@capforge/engine";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { CLI_BIN, resolveHome } from "../env.ts";
import { CliError } from "../errors.ts";
import { type ForgeSummary, forgeTarget } from "../forge-core.ts";
import { type CliContext, paint, table } from "../io.ts";
import { applySandboxFlag, checkNode, preflightSandbox } from "../preflight.ts";
import type { Command } from "./types.ts";

const MARKER = ".capforge-demo";
export const DEMO_TARGETS = ["jq", "sqlite3"] as const;

interface DemoCheck {
  target: string;
  label: string;
  ok: boolean;
  detail?: string;
}

/** Make `dir` empty and mark it as ours. Refuses to delete a directory that is not a previous demo directory. */
export async function prepareDemoDir(dir: string): Promise<void> {
  if (existsSync(dir)) {
    const entries = await readdir(dir);
    if (entries.length > 0 && !entries.includes(MARKER)) {
      throw new CliError("USAGE", `refusing to reuse ${dir}: it is not empty and was not created by 'capforge demo'`, [
        "Pick an empty or new directory with --out <dir>.",
      ]);
    }
    await rm(dir, { recursive: true, force: true });
  }
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, MARKER), "created by capforge demo; safe to delete\n");
}

type ToolResult = { isError?: boolean; structuredContent?: unknown; content?: unknown };
const text = (r: ToolResult) =>
  Array.isArray(r.content) ? r.content.map((c: { text?: string }) => c.text ?? "").join("\n") : "";

async function exerciseServer(
  ctx: CliContext,
  out: string,
  summary: ForgeSummary,
  noSandbox: boolean,
  checks: DemoCheck[],
  verbose: boolean,
): Promise<void> {
  const target = summary.target;
  const check = (label: string, ok: boolean, detail?: string) =>
    void checks.push({ target, label, ok, ...(detail ? { detail } : {}) });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [
      CLI_BIN,
      "serve",
      summary.package.name,
      "--home",
      out,
      "--principal",
      "demo-client",
      ...(noSandbox ? ["--no-sandbox"] : []),
    ],
    stderr: "pipe",
  });
  let stderr = "";
  transport.stderr?.on("data", (c: Buffer) => {
    stderr += c.toString();
    if (verbose) ctx.io.err(c.toString());
  });
  const client = new Client({ name: "capforge-demo-client", version: "0.1.0" });
  try {
    await client.connect(transport);
  } catch (e) {
    throw new CliError(
      "DEMO_FAILED",
      `could not start 'capforge serve' for ${summary.package.name}: ${(e as Error).message}`,
      stderr.trim().split("\n").slice(-6),
    );
  }
  try {
    const tools = (await client.listTools()).tools.map((t) => t.name);
    const call = (name: string, args: Record<string, unknown>) =>
      client
        .callTool({ name, arguments: args })
        .catch((e: Error) => ({ isError: true, content: [{ text: e.message }] }) as ToolResult) as Promise<ToolResult>;

    if (target === "jq") {
      check(
        "lists jq.eval; the approval-gated jq.eval_to_artifact is not offered",
        tools.includes("jq.eval") && !tools.includes("jq.eval_to_artifact"),
        tools.join(", "),
      );
      const r = await call("jq.eval", {
        filter: "[.[] | select(.stars > 1000) | .name]",
        input: [
          { name: "jq", stars: 33000 },
          { name: "tiny", stars: 3 },
        ],
      });
      check(
        "jq.eval filters real JSON",
        JSON.stringify((r.structuredContent as { results?: unknown })?.results) === '[["jq"]]',
        JSON.stringify(r.structuredContent),
      );
      const missing = await call("jq.eval", { filter: "1 + 1" });
      check(
        "jq.eval without input is a clear error (INPUT_REQUIRED), not an empty result",
        missing.isError === true && text(missing).startsWith("INPUT_REQUIRED"),
        text(missing).slice(0, 120),
      );
      const imp = await call("jq.eval", { filter: 'import "x" as $x {search:"/"}; $x', nullInput: true });
      check(
        "jq module import (host file read) is refused",
        imp.isError === true && /FILTER_DENIED|import/.test(text(imp)),
        text(imp).slice(0, 120),
      );
    } else {
      check(
        "lists sqlite3.query; write tools (execute, schema_change, destructive) are not offered",
        tools.includes("sqlite3.query") &&
          !tools.some((t) => ["sqlite3.execute", "sqlite3.schema_change", "sqlite3.destructive"].includes(t)),
        tools.join(", "),
      );
      const q = await call("sqlite3.query", { database: "demo.db", sql: "SELECT name, qty FROM items ORDER BY id" });
      const rows = JSON.stringify(q.structuredContent);
      check(
        "sqlite3.query reads the seeded database",
        q.isError !== true && rows.includes("apple") && rows.includes("banana"),
        rows.slice(0, 120),
      );
      const drop = await call("sqlite3.query", { database: "demo.db", sql: "DROP TABLE items" });
      check(
        "DROP TABLE through the read tool is refused (SQL_CLASS_DENIED)",
        drop.isError === true && /^SQL_(CLASS_DENIED|REJECTED)/.test(text(drop)),
        text(drop).slice(0, 120),
      );
      const after = await call("sqlite3.query", { database: "demo.db", sql: "SELECT count(*) AS n FROM items" });
      check(
        "the table is still there afterwards",
        after.isError !== true && JSON.stringify(after.structuredContent).includes('"n":2'),
        JSON.stringify(after.structuredContent).slice(0, 120),
      );
    }
  } finally {
    await client.close();
  }
}

export const demo: Command = {
  name: "demo",
  summary: "end to end on jq and sqlite3: discover, validate, package, serve over MCP, call, audit",
  usage: "capforge demo [--out <dir>] [--no-sandbox] [--json] [--verbose]",
  help: `Runs the whole pipeline for two real targets and exercises each package through a real MCP client over stdio:
  1. forge jq and sqlite3 (discover, validate against the real binaries, package, install),
  2. start \`capforge serve\` for each package and list its tools,
  3. make allowed calls and calls that must be refused (module import, DROP TABLE through a read tool, missing input),
  4. verify the audit log's hash chain and report which sandbox mode every call ran under.

It works in its own directory (default <home>/demo; $CAPFORGE_HOME or ~/.capforge/cli) which it recreates on every run, so
it is idempotent and never touches your real packages. It refuses to delete a directory it did not create.

Options:
  --out <dir>    demo directory (must be new/empty or a previous demo directory)
  --no-sandbox   development only: run targets without the OS sandbox (required on Windows/macOS; loud, audited)
  --json         print the summary as JSON
  --verbose      also show the server's stderr
Exit: 0 every check passed, 3 jq/sqlite3 missing or sandbox unavailable, 5 a check failed.`,
  async run(args, ctx) {
    const { values } = parseArgs({
      args,
      options: {
        out: { type: "string" },
        "no-sandbox": { type: "boolean" },
        json: { type: "boolean" },
        verbose: { type: "boolean" },
      },
      strict: true,
    });
    checkNode();
    const mode = applySandboxFlag(ctx, values["no-sandbox"]);
    const out = values.out ? resolve(ctx.cwd, values.out) : join(resolveHome(ctx, undefined), "demo");
    const noSandbox = mode === "off";
    const say = (s: string) => void (!values.json && ctx.io.out(`${s}\n`));
    say(`CAPFORGE demo: jq + sqlite3, end to end (${ctx.platform} ${ctx.arch}, Node ${process.versions.node})`);
    say(
      noSandbox
        ? paint(
            ctx,
            "yellow",
            "Sandbox: OFF (--no-sandbox): development only, targets run unisolated and every call is audited as such",
          )
        : ctx.platform === "win32"
          ? "Sandbox: required (AppContainer + Job Object)"
          : "Sandbox: required (bubblewrap)",
    );
    await preflightSandbox(ctx, mode);
    await prepareDemoDir(out);
    say(`Directory: ${out}\n`);

    const summaries: ForgeSummary[] = [];
    for (const [i, t] of DEMO_TARGETS.entries()) {
      say(`[${i + 1}/${DEMO_TARGETS.length}] ${t}: discover -> validate -> package`);
      const s = await forgeTarget(ctx, t, { home: out, force: true });
      summaries.push(s);
      say(
        `    ${s.package.name}@${s.package.version}: ${s.operations.length} operations, ${s.validation.passed}/${s.validation.total} validation cases passed against ${s.executable}`,
      );
    }

    const checks: DemoCheck[] = [];
    for (const s of summaries) {
      say(`[serve] ${s.package.name}: MCP client <-> capforge serve (stdio)`);
      await exerciseServer(ctx, out, s, noSandbox, checks, values.verbose === true);
    }

    const auditPath = join(out, "audit", "mcp.jsonl");
    const records = await readAuditLog(auditPath).catch(() => []);
    const chain = verifyAuditChain(records);
    const executed = records.filter((r) => r.sandbox);
    const isolated = executed.filter((r) => r.sandbox?.isolated).length;
    checks.push({
      target: "audit",
      label: `hash chain valid over ${records.length} audit records`,
      ok: chain.valid && records.length > 0,
    });
    checks.push({
      target: "audit",
      label: noSandbox
        ? `all ${executed.length} executions were recorded as unsandboxed (as requested)`
        : `all ${executed.length} executions ran isolated (sandbox report in the audit log)`,
      ok: executed.length > 0 && (noSandbox ? isolated === 0 : isolated === executed.length),
    });

    const passed = checks.filter((c) => c.ok).length;
    const result = {
      ok: passed === checks.length,
      platform: ctx.platform,
      sandbox: noSandbox ? "off" : "required",
      directory: out,
      packages: summaries.map((s) => ({
        name: s.package.name,
        version: s.package.version,
        validation: s.validation,
        operations: s.operations.length,
      })),
      checks,
      audit: {
        path: auditPath,
        records: records.length,
        chainValid: chain.valid,
        isolatedExecutions: isolated,
        executions: executed.length,
      },
    };
    if (values.json) {
      ctx.io.out(`${JSON.stringify(result, null, 2)}\n`);
    } else {
      say("");
      say(
        table(
          summaries.map((s) => [
            s.target,
            `${s.package.name}@${s.package.version}`,
            String(s.operations.length),
            `${s.validation.passed}/${s.validation.total}`,
          ]),
          ["target", "package", "operations", "validation"],
        ),
      );
      say("");
      for (const c of checks)
        say(
          `  ${c.ok ? paint(ctx, "green", "[ ok ]") : paint(ctx, "red", "[FAIL]")} ${c.target}: ${c.label}${c.ok || !c.detail ? "" : `\n         got: ${c.detail}`}`,
        );
      say(`\n${passed}/${checks.length} checks passed. Audit log: ${auditPath}`);
      say(`Next: capforge forge jq && capforge mcp-config jq-capabilities${noSandbox ? " --no-sandbox" : ""}`);
    }
    if (!result.ok) throw new CliError("DEMO_FAILED", `${checks.length - passed} demo check(s) failed`);
  },
};

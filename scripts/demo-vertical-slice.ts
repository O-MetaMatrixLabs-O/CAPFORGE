/**
 * First-milestone vertical slice, end to end against the real jq binary:
 *   intake -> inspect -> capability map -> harness -> validate -> compile package -> registry install
 *   -> native MCP server (stdio, separate process) -> external MCP client discovers + invokes -> audit record.
 *
 *   node scripts/demo-vertical-slice.ts [--out .capforge/demo]
 */
import { mkdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { jqProfile } from "@capforge/adapter-jq";
import { forgeLocalCli, readAuditLog, verifyAuditChain } from "@capforge/engine";
import { FileRegistry } from "@capforge/registry";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const { values } = parseArgs({ options: { out: { type: "string", default: ".capforge/demo" } } });
const out = resolve(values.out as string);
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

const log = (step: string, detail: unknown) =>
  console.log(`\n== ${step}\n${typeof detail === "string" ? detail : JSON.stringify(detail, null, 2)}`);

const pkgDir = join(out, "package");
const { map, report } = await forgeLocalCli(jqProfile, { outDir: pkgDir });
log("1-2. target intake + inspection", {
  target: map.target,
  observedOptions: map.observedOptions.length,
  evidence: map.evidence.length,
});
log(
  "3. capability map",
  map.operations.map((o) => ({ id: o.id, status: o.status, confidence: o.confidence, permissions: o.permissions })),
);
log("4-6. harness validation against real jq", report.summary);
log("5. capability package", pkgDir);

const registry = new FileRegistry(join(out, "registry"));
const entry = await registry.install(pkgDir);
log("registry install", { name: entry.name, version: entry.version, path: entry.path });

const auditPath = join(out, "audit", "mcp.jsonl");
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [
    resolve("packages/bridge-mcp/src/bin/capforge-mcp.ts"),
    "--package",
    entry.path,
    "--audit",
    auditPath,
    "--artifacts",
    join(out, "artifacts"),
    "--principal",
    "demo-client",
  ],
  stderr: "inherit",
});
const client = new Client({ name: "capforge-demo-client", version: "0.1.0" });
await client.connect(transport);
const { tools } = await client.listTools();
log(
  "7-8. MCP tools discovered by external client",
  tools.map((t) => ({ name: t.name, readOnly: t.annotations?.readOnlyHint })),
);
const result = await client.callTool({
  name: "jq.eval",
  arguments: {
    filter: "[.[] | select(.stars > 1000) | .name]",
    input: [
      { name: "jq", stars: 33000 },
      { name: "tiny", stars: 3 },
    ],
  },
});
log("8. MCP tools/call jq.eval", result.structuredContent);
const denied = await client
  .callTool({ name: "jq.eval_to_artifact", arguments: { filter: ".", input: 1, artifactName: "x.json" } })
  .catch((e: Error) => ({ error: e.message }));
log("8b. ungranted write operation", denied);
await client.close();

const records = await readAuditLog(auditPath);
log("9. audit record(s)", { count: records.length, chain: verifyAuditChain(records), last: records.at(-1) });

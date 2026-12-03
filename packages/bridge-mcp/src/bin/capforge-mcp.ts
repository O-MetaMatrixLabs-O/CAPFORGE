#!/usr/bin/env node
/**
 * capforge-mcp — serve a CAPFORGE capability package over MCP stdio.
 *
 *   node packages/bridge-mcp/src/bin/capforge-mcp.ts --package <dir> [--grant a,b|*] [--allow read,write]
 *        [--approve op] [--audit file.jsonl] [--artifacts dir] [--workspace dir] [--principal name] [--no-sandbox]
 *
 * Every target process runs inside the bubblewrap OS sandbox (ADR-0013). If it is unavailable, calls fail with
 * SANDBOX_UNAVAILABLE. `--no-sandbox` / CAPFORGE_SANDBOX=off disables it for development: loud and audited.
 *
 * State defaults to an absolute directory that does not depend on the working directory:
 * $CAPFORGE_HOME, else ~/.capforge/mcp (audit/mcp.jsonl, artifacts/). Several servers may share one audit file:
 * appends are file-locked and the hash chain stays valid across processes.
 *
 * Defaults are least-privilege: only operations that need no approval are granted, only the `read`
 * permission class is allowed, nothing is pre-approved. stdout is the protocol channel; logs go to stderr.
 */
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { PermissionClass } from "@capforge/capability-spec";
import {
  executionProviderFor,
  Harness,
  JsonlAuditLog,
  loadPackage,
  needsApproval,
  Policy,
  type SandboxMode,
  sandboxModeFromEnv,
  sandboxStatus,
  stateHome,
} from "@capforge/engine";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createCapabilityMcpServer, withheldOperations } from "../index.ts";

const { values } = parseArgs({
  options: {
    package: { type: "string" },
    grant: { type: "string" },
    allow: { type: "string", default: "read" },
    approve: { type: "string", default: "" },
    audit: { type: "string" },
    artifacts: { type: "string" },
    workspace: { type: "string" },
    principal: { type: "string", default: "mcp:stdio" },
    "no-sandbox": { type: "boolean", default: false },
  },
  strict: true,
});

const home = stateHome("mcp");
const auditPath = resolve(values.audit ?? `${home}/audit/mcp.jsonl`);
const artifactDir = resolve(values.artifacts ?? `${home}/artifacts`);

if (!values.package) {
  console.error("capforge-mcp: --package <dir> is required");
  process.exit(2);
}

const list = (s: string | undefined) =>
  (s ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);

const pkg = await loadPackage(resolve(values.package));
const grants =
  values.grant === "*"
    ? "*"
    : values.grant
      ? list(values.grant)
      : pkg.map.operations.filter((o) => !needsApproval(o)).map((o) => o.id);
const policy = new Policy({
  grants,
  allowedPermissions: list(values.allow).map((p) => PermissionClass.parse(p)),
  preApproved: list(values.approve),
});
// The OS sandbox is required by default; `--no-sandbox` (or CAPFORGE_SANDBOX=off) is a loud, audited dev opt-out.
const sandboxMode: SandboxMode = values["no-sandbox"] ? "off" : sandboxModeFromEnv();
const harness = new Harness({
  executionProvider: executionProviderFor(sandboxMode),
  map: pkg.map,
  policy,
  audit: new JsonlAuditLog(auditPath),
  artifactDir,
  ...(values.workspace ? { workspaceDir: resolve(values.workspace) } : {}),
});

serveStdio(() => createCapabilityMcpServer({ harness, principal: values.principal, packageInfo: pkg.manifest }));
console.error(
  `capforge-mcp: serving ${pkg.manifest.metadata.name}@${pkg.manifest.metadata.version} ` +
    `(${
      harness
        .usableOperations()
        .map((o) => o.id)
        .join(", ") || "no operations offered"
    }) on stdio; audit log: ${auditPath}`,
);
const sb = sandboxStatus(sandboxMode);
console.error(`capforge-mcp: sandbox ${sb.mode}: ${sb.detail}`);
for (const w of withheldOperations(harness)) console.error(`capforge-mcp: not offering ${w.id}: ${w.reason}`);

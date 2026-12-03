#!/usr/bin/env node
/**
 * capforge-mcp — serve a CAPFORGE capability package over MCP stdio.
 *
 *   node packages/bridge-mcp/src/bin/capforge-mcp.ts --package <dir> [--grant a,b|*] [--allow read,write]
 *        [--approve op] [--audit file.jsonl] [--artifacts dir] [--workspace dir] [--principal name]
 *
 * State defaults to an absolute directory that does not depend on the working directory:
 * $CAPFORGE_HOME, else ~/.capforge/mcp (audit/mcp.jsonl, artifacts/). Do not point two servers that run at the
 * same time at one audit file: cross-process hash-chain safety is not implemented yet.
 *
 * Defaults are least-privilege: only operations that need no approval are granted, only the `read`
 * permission class is allowed, nothing is pre-approved. stdout is the protocol channel; logs go to stderr.
 */
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { PermissionClass } from "@capforge/capability-spec";
import { Harness, JsonlAuditLog, loadPackage, needsApproval, Policy, stateHome } from "@capforge/engine";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createCapabilityMcpServer } from "../index.ts";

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
const harness = new Harness({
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
        .visibleOperations()
        .map((o) => o.id)
        .join(", ") || "no operations visible"
    }) on stdio; audit log: ${auditPath}`,
);

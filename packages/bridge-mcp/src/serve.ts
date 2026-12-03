/**
 * Start a CAPFORGE capability package as an MCP stdio server. Shared by the `capforge-mcp` bin and `capforge serve`.
 * Failures are CapforgeErrors with stable codes (no stack traces); stdout is the protocol channel, logs go to stderr.
 */
import { accessSync, constants, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { PermissionClass } from "@capforge/capability-spec";
import {
  CapforgeError,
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
import { createCapabilityMcpServer, withheldOperations } from "./index.ts";

export const SERVE_OPTIONS = {
  package: { type: "string" },
  grant: { type: "string" },
  allow: { type: "string", default: "read" },
  approve: { type: "string", default: "" },
  audit: { type: "string" },
  artifacts: { type: "string" },
  workspace: { type: "string" },
  principal: { type: "string", default: "mcp:stdio" },
  "no-sandbox": { type: "boolean", default: false },
  help: { type: "boolean", short: "h", default: false },
} as const;

export const SERVE_HELP = `Options:
  --package <dir>       capability package directory (required)
  --grant <ids|*>       operation ids to expose (default: every operation that needs no approval)
  --allow <classes>     permission classes to allow, comma separated (default: read)
  --approve <ids>       operations pre-approved by you, the operator (default: none)
  --workspace <dir>     directory operations may read (sqlite3 databases live here)
  --audit <file>        audit log (default: <home>/audit/mcp.jsonl)
  --artifacts <dir>     artifact directory (default: <home>/artifacts)
  --principal <name>    caller name recorded in the audit log (default: mcp:stdio)
  --no-sandbox          development only: run targets without the OS sandbox (loud, audited)
  -h, --help            show this help
State <home> is $CAPFORGE_HOME or ~/.capforge/mcp.`;

const list = (s: string | undefined) =>
  (s ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);

export type ServeParse = ReturnType<typeof parseServeArgs>;

export function parseServeArgs(argv: string[], prog: string) {
  try {
    return parseArgs({ args: argv, options: SERVE_OPTIONS, strict: true });
  } catch (e) {
    throw new CapforgeError("USAGE", `${(e as Error).message.split("\n")[0]} (see '${prog} --help')`);
  }
}

/** Load the package and start serving on stdio. Resolves once the server is running. */
export async function runMcpServe(argv: string[], prog = "capforge-mcp"): Promise<void> {
  const { values } = parseServeArgs(argv, prog);
  if (!values.package) {
    throw new CapforgeError("USAGE", `--package <dir> is required (see '${prog} --help')`);
  }
  const home = stateHome("mcp");
  const auditPath = resolve(values.audit ?? join(home, "audit", "mcp.jsonl"));
  const artifactDir = resolve(values.artifacts ?? join(home, "artifacts"));

  let allowed: PermissionClass[];
  try {
    allowed = list(values.allow).map((p) => PermissionClass.parse(p));
  } catch {
    throw new CapforgeError(
      "USAGE",
      `--allow must be a comma separated list of: ${PermissionClass.options.join(", ")} (got '${values.allow}')`,
    );
  }

  const pkgDir = resolve(values.package);
  const pkg = await loadPackage(pkgDir).catch((e: unknown) => {
    if (e instanceof CapforgeError) throw e;
    if ((e as NodeJS.ErrnoException).code === "ENOENT") {
      throw new CapforgeError(
        "PACKAGE_NOT_FOUND",
        `no capability package at ${pkgDir} (expected a directory with manifest.yaml)`,
      );
    }
    throw e;
  });

  const known = pkg.map.operations.map((o) => o.id);
  const requested = values.grant === "*" ? [] : list(values.grant);
  const unknown = [...requested, ...list(values.approve)].filter((id) => !known.includes(id));
  if (unknown.length > 0) {
    throw new CapforgeError(
      "USAGE",
      `unknown operation id(s): ${unknown.join(", ")}. This package has: ${known.join(", ")}`,
    );
  }

  try {
    mkdirSync(dirname(auditPath), { recursive: true });
    accessSync(dirname(auditPath), constants.W_OK);
  } catch {
    throw new CapforgeError(
      "AUDIT_UNWRITABLE",
      `cannot write the audit log directory ${dirname(auditPath)}; pass --audit <file> or set CAPFORGE_HOME`,
    );
  }

  const grants =
    values.grant === "*"
      ? "*"
      : values.grant
        ? requested
        : pkg.map.operations.filter((o) => !needsApproval(o)).map((o) => o.id);
  const policy = new Policy({ grants, allowedPermissions: allowed, preApproved: list(values.approve) });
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
    `${prog}: serving ${pkg.manifest.metadata.name}@${pkg.manifest.metadata.version} ` +
      `(${
        harness
          .usableOperations()
          .map((o) => o.id)
          .join(", ") || "no operations offered"
      }) on stdio; audit log: ${auditPath}`,
  );
  const sb = sandboxStatus(sandboxMode);
  console.error(`${prog}: sandbox ${sb.mode}: ${sb.detail}`);
  for (const w of withheldOperations(harness)) console.error(`${prog}: not offering ${w.id}: ${w.reason}`);
}

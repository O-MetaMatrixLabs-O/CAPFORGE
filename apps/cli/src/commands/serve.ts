import { existsSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { runMcpServe, SERVE_HELP } from "@capforge/bridge-mcp";
import { loadPackage } from "@capforge/engine";
import { resolveHome, resolvePackageRef, workspaceFor } from "../env.ts";
import { CliError } from "../errors.ts";
import { applySandboxFlag, checkNode, preflightSandbox } from "../preflight.ts";
import type { Command } from "./types.ts";

const OPTIONS = {
  home: { type: "string" },
  grant: { type: "string" },
  allow: { type: "string" },
  approve: { type: "string" },
  audit: { type: "string" },
  artifacts: { type: "string" },
  workspace: { type: "string" },
  principal: { type: "string" },
  "no-sandbox": { type: "boolean" },
} as const;

/** Arguments for the MCP server that `capforge serve <package>` stands for. Exported for `mcp-config` and tests. */
export function serveArgs(
  values: Partial<Record<keyof typeof OPTIONS, string | boolean | undefined>>,
  packageDir: string,
  packageName: string | undefined,
  home: string,
): string[] {
  const out = ["--package", packageDir];
  const flag = (name: string, v: string | boolean | undefined) => {
    if (typeof v === "string") out.push(`--${name}`, v);
  };
  flag("grant", values.grant);
  flag("allow", values.allow);
  flag("approve", values.approve);
  flag("principal", values.principal);
  out.push("--audit", typeof values.audit === "string" ? values.audit : join(home, "audit", "mcp.jsonl"));
  out.push("--artifacts", typeof values.artifacts === "string" ? values.artifacts : join(home, "artifacts"));
  const defaultWorkspace = packageName ? workspaceFor(home, packageName) : undefined;
  if (typeof values.workspace === "string") out.push("--workspace", values.workspace);
  else if (defaultWorkspace && existsSync(defaultWorkspace)) out.push("--workspace", defaultWorkspace);
  if (values["no-sandbox"] === true) out.push("--no-sandbox");
  return out;
}

export const serve: Command = {
  name: "serve",
  summary: "run a package as an MCP server on stdio (what MCP clients launch)",
  usage: "capforge serve <package[@version] | directory> [options]",
  help: `Starts the MCP stdio server for an installed package. stdout carries the protocol, so all messages go to stderr.
Use \`capforge mcp-config <package>\` to get the client configuration that launches this command.

<package> is a registry name (optionally name@version) or a package directory. Options:
  --home <dir>          state directory (default: $CAPFORGE_HOME or ~/.capforge/cli); audit log, artifacts and the
                        sqlite3 workspace live below it
  --grant <ids|*>       operation ids to expose (default: every operation that needs no approval)
  --allow <classes>     permission classes allowed, comma separated (default: read)
  --approve <ids>       operations you pre-approve (needed for write/schema/destructive tools)
  --workspace <dir>     directory operations may read (default: <home>/workspaces/<package> if it exists)
  --audit <file>        audit log (default: <home>/audit/mcp.jsonl)
  --artifacts <dir>     artifact directory (default: <home>/artifacts)
  --principal <name>    caller name recorded in the audit log
  --no-sandbox          development only: no OS sandbox (required on Windows/macOS; loud, audited)

Defaults are least privilege. If the sandbox is required and cannot work, serve refuses to start and says why
(run \`capforge doctor\`). Exit: 0 when the client closes the connection, 2 usage, 3 sandbox unavailable, 4 package not found.

Underlying server options:
${SERVE_HELP.split("\n")
  .map((l) => `  ${l}`)
  .join("\n")}`,
  async run(args, ctx) {
    const { values, positionals } = parseArgs({ args, options: OPTIONS, allowPositionals: true, strict: true });
    const ref = positionals[0];
    if (!ref || positionals.length > 1) {
      throw new CliError(
        "USAGE",
        "serve needs one package, e.g. 'capforge serve jq-capabilities' (see 'capforge list')",
      );
    }
    checkNode();
    const home = resolveHome(ctx, values.home);
    const mode = applySandboxFlag(ctx, values["no-sandbox"]);
    const { dir } = await resolvePackageRef(ctx, ref, home);
    const name = (await loadPackage(dir)).manifest.metadata.name;
    await preflightSandbox(ctx, mode);
    await runMcpServe(serveArgs(values, dir, name, home), "capforge serve");
  },
};

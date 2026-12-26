import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { loadPackage } from "@capforge/engine";
import { CLI_BIN, resolveHome, resolvePackageRef, workspaceFor } from "../env.ts";
import { CliError } from "../errors.ts";
import type { CliContext } from "../io.ts";
import { checkNode } from "../preflight.ts";
import type { Command } from "./types.ts";

export type McpConfigFormat = "claude-desktop" | "cursor" | "vscode";
export const FORMATS: McpConfigFormat[] = ["claude-desktop", "cursor", "vscode"];

export interface McpConfigInput {
  format: McpConfigFormat;
  serverName: string;
  /** Absolute path of the Node.js binary that runs the CLI. */
  nodePath: string;
  /** Absolute path of apps/cli/src/bin/capforge.ts. */
  cliPath: string;
  packageDir: string;
  home: string;
  workspace?: string | undefined;
  grant?: string | undefined;
  allow?: string | undefined;
  approve?: string | undefined;
  noSandbox?: boolean | undefined;
}

/**
 * Pure builder for the client configuration. No shell is involved anywhere: the client starts `command` with `args`
 * as separate arguments, so paths with spaces need no quoting. JSON escaping is what makes Windows paths safe
 * (`C:\\Program Files\\nodejs\\node.exe` is written with doubled backslashes).
 */
export function buildMcpConfig(i: McpConfigInput): unknown {
  const args = [i.cliPath, "serve", i.packageDir, "--home", i.home];
  if (i.workspace) args.push("--workspace", i.workspace);
  if (i.grant) args.push("--grant", i.grant);
  if (i.allow) args.push("--allow", i.allow);
  if (i.approve) args.push("--approve", i.approve);
  if (i.noSandbox) args.push("--no-sandbox");
  const server = i.format === "vscode" ? { type: "stdio", command: i.nodePath, args } : { command: i.nodePath, args };
  return i.format === "vscode" ? { servers: { [i.serverName]: server } } : { mcpServers: { [i.serverName]: server } };
}

export function configFileHint(format: McpConfigFormat, platform: NodeJS.Platform): string {
  switch (format) {
    case "claude-desktop":
      return platform === "win32"
        ? "Claude Desktop: merge into %APPDATA%\\Claude\\claude_desktop_config.json (Settings > Developer > Edit Config), then restart it."
        : platform === "darwin"
          ? "Claude Desktop: merge into ~/Library/Application Support/Claude/claude_desktop_config.json (Settings > Developer > Edit Config), then restart it."
          : "Claude Desktop (where available): merge into ~/.config/Claude/claude_desktop_config.json, then restart it.";
    case "cursor":
      return "Cursor: merge into ~/.cursor/mcp.json (all projects) or <project>/.cursor/mcp.json.";
    case "vscode":
      return "VS Code: merge into <project>/.vscode/mcp.json (or use 'MCP: Open User Configuration').";
  }
}

export const mcpConfig: Command = {
  name: "mcp-config",
  summary: "print a ready-to-paste MCP client configuration (Claude Desktop, Cursor, VS Code)",
  usage: "capforge mcp-config <package[@version] | directory> [--format claude-desktop|cursor|vscode] [options]",
  help: `Prints JSON on stdout (and only JSON, so it can be redirected to a file). Notes go to stderr.
The configuration launches \`capforge serve\` with this machine's absolute paths for Node, the CLI, the package and the
state directory. It is machine-specific: generate it on the machine that runs the client.

Options:
  --format <f>     claude-desktop (default), cursor (same shape) or vscode (\`servers\` key, \`type: stdio\`)
  --name <server>  key to use under mcpServers (default: capforge-<target>)
  --grant, --allow, --approve, --workspace   passed through to \`capforge serve\` (least privilege by default)
  --no-sandbox     add --no-sandbox to the launched command (development only; needed on macOS)
  --home <dir>     state directory (default: $CAPFORGE_HOME or ~/.capforge/cli)

On macOS there is no OS sandbox yet: without --no-sandbox the server starts but refuses every tool call, so a note on
stderr tells you. On Windows the sandbox is an AppContainer + Job Object (first slice, ADR-0015). Verify the config file location against your client's current documentation.
Exit: 0 ok, 2 usage, 4 package not found.`,
  async run(args, ctx: CliContext) {
    const { values, positionals } = parseArgs({
      args,
      options: {
        format: { type: "string" },
        name: { type: "string" },
        grant: { type: "string" },
        allow: { type: "string" },
        approve: { type: "string" },
        workspace: { type: "string" },
        home: { type: "string" },
        "no-sandbox": { type: "boolean" },
      },
      allowPositionals: true,
      strict: true,
    });
    const ref = positionals[0];
    if (!ref || positionals.length > 1) {
      throw new CliError(
        "USAGE",
        "mcp-config needs one package, e.g. 'capforge mcp-config jq-capabilities' (see 'capforge list')",
      );
    }
    const format = (values.format ?? "claude-desktop") as McpConfigFormat;
    if (!FORMATS.includes(format)) {
      throw new CliError("USAGE", `--format must be one of: ${FORMATS.join(", ")} (got '${values.format}')`);
    }
    checkNode();
    const home = resolveHome(ctx, values.home);
    const { dir } = await resolvePackageRef(ctx, ref, home);
    const pkg = await loadPackage(dir);
    const name = pkg.manifest.metadata.name;
    const target = pkg.manifest.target.name;
    const defaultWorkspace = workspaceFor(home, name);
    const serverName = values.name ?? `capforge-${target}`;
    const config = buildMcpConfig({
      format,
      serverName,
      nodePath: process.execPath,
      cliPath: CLI_BIN,
      packageDir: dir,
      home,
      workspace: values.workspace
        ? resolve(ctx.cwd, values.workspace)
        : existsSync(defaultWorkspace)
          ? defaultWorkspace
          : undefined,
      grant: values.grant,
      allow: values.allow,
      approve: values.approve,
      noSandbox: values["no-sandbox"],
    });
    ctx.io.out(`${JSON.stringify(config, null, 2)}\n`);
    ctx.io.err(`${configFileHint(format, ctx.platform)}\n`);
    if (
      ctx.platform !== "linux" &&
      ctx.platform !== "win32" &&
      values["no-sandbox"] !== true &&
      ctx.env.CAPFORGE_SANDBOX !== "off"
    ) {
      ctx.io.err(
        `Note: there is no OS sandbox on ${ctx.platform} yet, so this server would refuse every tool call. For development only, re-run with --no-sandbox ` +
          `(targets then run unisolated with your permissions; every call is audited as such).\n`,
      );
    }
    if (values["no-sandbox"] === true) {
      ctx.io.err("WARNING: --no-sandbox is in the config: tools run without OS isolation. Development only.\n");
    }
  },
};

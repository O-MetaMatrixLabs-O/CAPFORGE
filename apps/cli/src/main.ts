/**
 * `capforge` command dispatcher. Every failure is one line `capforge: CODE: message` (plus hint lines) and a documented
 * exit code (errors.ts); stack traces only with --debug (or CAPFORGE_DEBUG=1).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { CapforgeError } from "@capforge/engine";
import { demo } from "./commands/demo.ts";
import { doctor } from "./commands/doctor.ts";
import { forge } from "./commands/forge.ts";
import { inspect } from "./commands/inspect.ts";
import { list } from "./commands/list.ts";
import { mcpConfig } from "./commands/mcp-config.ts";
import { serve } from "./commands/serve.ts";
import type { Command } from "./commands/types.ts";
import { CliError, EXIT, exitCodeFor } from "./errors.ts";
import { type CliContext, processContext } from "./io.ts";

export const COMMANDS: Command[] = [doctor, forge, serve, mcpConfig, list, inspect, demo];

export function version(): string {
  const pkg = JSON.parse(readFileSync(resolve(import.meta.dirname, "..", "package.json"), "utf8")) as {
    version: string;
  };
  return pkg.version;
}

export const EXIT_CODE_HELP = `Exit codes:
  0  success
  1  internal error (a bug; re-run with --debug)
  2  usage error (unknown command or flag, missing argument)
  3  environment problem (Node too old, target binary missing, sandbox unavailable, doctor check failed)
  4  not found (package, unsupported target)
  5  failed (validation failed, a demo check failed)`;

export function topHelp(): string {
  const width = Math.max(...COMMANDS.map((c) => c.name.length));
  return `capforge ${version()}: discover what software can do and serve it to AI agents as permissioned MCP tools.

Usage: capforge <command> [options]

Commands:
${COMMANDS.map((c) => `  ${c.name.padEnd(width)}  ${c.summary}`).join("\n")}
  ${"help".padEnd(width)}  show help for a command

Global options:
  -h, --help     show help (also: capforge <command> --help)
  -v, --version  show the version
  --debug        show stack traces for unexpected errors (or CAPFORGE_DEBUG=1)

Environment:
  CAPFORGE_HOME     state directory (default ~/.capforge/cli)
  CAPFORGE_SANDBOX  'off' disables the OS sandbox (development only; same as --no-sandbox)

Quick start: capforge doctor && capforge demo     (add --no-sandbox on macOS; on Windows, doctor says whether
             your jq/sqlite3 run inside the sandbox: Chocolatey .exe shims do not yet)

${EXIT_CODE_HELP}
`;
}

function commandHelp(c: Command): string {
  return `${c.summary}\n\nUsage: ${c.usage}\n\n${c.help}\n\n${EXIT_CODE_HELP}\n`;
}

function usageError(message: string): CliError {
  return new CliError("USAGE", message, ["Run 'capforge --help' for the command list."]);
}

/** Run the CLI; returns the exit code instead of exiting, so it can be tested in-process. */
export async function main(
  argv: string[],
  ctx: CliContext = processContext(),
  commands: Command[] = COMMANDS,
): Promise<number> {
  const debug = ctx.debug || argv.includes("--debug");
  const args = argv.filter((a) => a !== "--debug");
  try {
    const [first, ...rest] = args;
    if (first === undefined || first === "-h" || first === "--help") {
      ctx.io.out(topHelp());
      return first === undefined ? EXIT.USAGE : EXIT.OK;
    }
    if (first === "-v" || first === "--version") {
      ctx.io.out(`${version()}\n`);
      return EXIT.OK;
    }
    if (first === "help") {
      if (!rest[0]) {
        ctx.io.out(topHelp());
        return EXIT.OK;
      }
      const c = COMMANDS.find((x) => x.name === rest[0]);
      if (!c) throw usageError(`unknown command '${rest[0]}'`);
      ctx.io.out(commandHelp(c));
      return EXIT.OK;
    }
    const command = commands.find((c) => c.name === first);
    if (!command) {
      const near = commands.filter((c) => c.name.startsWith(first.slice(0, 2))).map((c) => c.name);
      throw usageError(`unknown command '${first}'${near.length ? ` (did you mean: ${near.join(", ")}?)` : ""}`);
    }
    if (rest.includes("-h") || rest.includes("--help")) {
      ctx.io.out(commandHelp(command));
      return EXIT.OK;
    }
    try {
      await command.run(rest, ctx);
    } catch (e) {
      // node:util parseArgs failures are usage errors, not bugs.
      const code = (e as { code?: string }).code;
      if (typeof code === "string" && code.startsWith("ERR_PARSE_ARGS")) {
        throw new CliError(
          "USAGE",
          (e as Error).message.split("\n")[0]?.replace(/\. To specify a positional.*$/, "") ?? "bad arguments",
          [`Run 'capforge ${command.name} --help' for the options.`],
        );
      }
      throw e;
    }
    return EXIT.OK;
  } catch (e) {
    return report(ctx, e, debug);
  }
}

function report(ctx: CliContext, e: unknown, debug: boolean): number {
  const code = e instanceof CapforgeError ? e.code : "INTERNAL";
  const message = e instanceof Error ? e.message : String(e);
  ctx.io.err(`capforge: ${code}: ${message}\n`);
  if (e instanceof CliError) for (const h of e.hints) ctx.io.err(`  ${h}\n`);
  if (code === "INTERNAL")
    ctx.io.err("  This looks like a bug. Re-run with --debug for details and please report it.\n");
  if (debug && e instanceof Error && e.stack) ctx.io.err(`${e.stack}\n`);
  return exitCodeFor(code);
}

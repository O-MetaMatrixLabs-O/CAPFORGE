#!/usr/bin/env node
/**
 * capforge-mcp — serve a CAPFORGE capability package over MCP stdio. (`capforge serve` is the friendlier front end.)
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
 * Errors print one line `capforge-mcp: CODE: message` and exit 2 (usage) or 1; use --debug for a stack trace.
 */
import { CapforgeError } from "@capforge/engine";
import { parseServeArgs, runMcpServe, SERVE_HELP } from "../serve.ts";

const argv = process.argv.slice(2).filter((a) => a !== "--debug");
const debug = process.argv.includes("--debug") || process.env.CAPFORGE_DEBUG === "1";
try {
  if (parseServeArgs(argv, "capforge-mcp").values.help) {
    console.error(`Usage: capforge-mcp --package <dir> [options]\n\n${SERVE_HELP}`);
    process.exit(0);
  }
  await runMcpServe(argv, "capforge-mcp");
} catch (e) {
  const code = e instanceof CapforgeError ? e.code : "INTERNAL";
  console.error(`capforge-mcp: ${code}: ${e instanceof Error ? e.message : String(e)}`);
  if (debug && e instanceof Error) console.error(e.stack);
  process.exit(code === "USAGE" ? 2 : 1);
}

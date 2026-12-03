# Examples

- `pnpm demo` (`capforge demo`) — jq and sqlite3 end to end: forge, serve over MCP, call, audit (`apps/cli/src/commands/demo.ts`).
- [mcp-client-config.json](mcp-client-config.json) — the shape of a stdio client configuration. Do not hand-edit it: `capforge mcp-config <package>` prints the same thing with your real absolute paths (Windows paths and `--no-sandbox` included).

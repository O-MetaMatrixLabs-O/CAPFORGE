/** Empty states always say the exact command that fills them. */
export const COMMANDS = {
  forgeJq: "capforge forge jq",
  forgeSqlite: "capforge forge sqlite3",
  demo: "capforge demo",
  doctor: "capforge doctor",
  serve: (pkg: string) => `capforge serve ${pkg}`,
  mcpConfig: (pkg: string) => `capforge mcp-config ${pkg}`,
  startApi: "pnpm server",
} as const;

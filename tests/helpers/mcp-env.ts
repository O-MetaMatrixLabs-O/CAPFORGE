import { getDefaultEnvironment } from "@modelcontextprotocol/client/stdio";

/**
 * Environment for a spawned MCP server in tests. The SDK's default environment is a small allow-list that does
 * not include CAPFORGE_SANDBOX, so on a platform without a sandbox (Windows CI) the server would refuse every
 * call. Carry the operator's sandbox choice through explicitly; nothing else is inherited.
 */
export function mcpServerEnv(extra: Record<string, string> = {}): Record<string, string> {
  return {
    ...getDefaultEnvironment(),
    ...(process.env.CAPFORGE_SANDBOX ? { CAPFORGE_SANDBOX: process.env.CAPFORGE_SANDBOX } : {}),
    ...extra,
  };
}

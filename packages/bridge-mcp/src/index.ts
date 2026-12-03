/**
 * Native MCP server for CAPFORGE capability packages.
 *
 * Every tool handler calls the shared Harness directly (no shell translation, no per-protocol logic):
 * authorization, input/output validation, sandboxing and auditing are identical to every other surface.
 * Capability filtering: only operations visible under the session policy are registered, so ungranted
 * operations are neither listed nor callable.
 */
import type { Operation } from "@capforge/capability-spec";
import type { Harness } from "@capforge/engine";
import { needsApproval } from "@capforge/engine";
import { fromJsonSchema, McpServer } from "@modelcontextprotocol/server";

export const BRIDGE_VERSION = "0.1.0";

export interface CapabilityMcpOptions {
  harness: Harness;
  /** Identity recorded in audit records for calls arriving through this server. */
  principal: string;
  /** Package metadata served as a resource. */
  packageInfo?: Record<string, unknown>;
}

export function toolAnnotations(op: Operation) {
  const readOnly = op.permissions.every((p) => p === "read");
  return {
    title: op.title,
    readOnlyHint: readOnly,
    destructiveHint: op.permissions.includes("destructive"),
    idempotentHint: readOnly,
    openWorldHint: op.permissions.includes("network"),
  };
}

export function createCapabilityMcpServer(opts: CapabilityMcpOptions): McpServer {
  const { harness } = opts;
  const server = new McpServer(
    { name: `capforge-${harness.map.target.name}`, version: BRIDGE_VERSION },
    {
      instructions:
        `CAPFORGE capability server for ${harness.map.target.name} ${harness.map.target.version ?? ""}. ` +
        "Tools execute the real application inside the CAPFORGE harness. Every call is authorized and audited.",
    },
  );

  for (const op of harness.visibleOperations()) {
    server.registerTool(
      op.id,
      {
        title: op.title,
        description: `${op.description} [status: ${op.status}; permissions: ${op.permissions.join(",")}${needsApproval(op) ? "; requires operator pre-approval" : ""}]`,
        inputSchema: fromJsonSchema<Record<string, unknown>>(op.input as never),
        outputSchema: fromJsonSchema<Record<string, unknown>>(op.output as never),
        annotations: toolAnnotations(op),
      },
      async (args: Record<string, unknown>) => {
        const res = await harness.invoke(op.id, args, { principal: opts.principal, channel: "mcp", approved: false });
        if (res.ok) {
          return {
            content: [{ type: "text" as const, text: JSON.stringify(res.output) }],
            structuredContent: res.output,
            _meta: { "capforge/auditId": res.auditId },
          };
        }
        return {
          content: [{ type: "text" as const, text: `${res.error.code}: ${res.error.message}` }],
          isError: true,
          _meta: { "capforge/auditId": res.auditId, "capforge/errorCode": res.error.code },
        };
      },
    );
  }

  server.registerResource(
    "capability-map",
    "capforge://capability-map",
    {
      title: "Capability map",
      description: "CAPFORGE Capability Specification document for this package",
      mimeType: "application/json",
    },
    async (uri: URL) => ({
      contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(visibleMap(harness)) }],
    }),
  );
  if (opts.packageInfo) {
    const info = opts.packageInfo;
    server.registerResource(
      "package-manifest",
      "capforge://package/manifest",
      { title: "Package manifest", mimeType: "application/json" },
      async (uri: URL) => ({ contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(info) }] }),
    );
  }
  return server;
}

/** The capability map, restricted to operations visible under the current policy. */
function visibleMap(harness: Harness) {
  const visible = new Set(harness.visibleOperations().map((o) => o.id));
  return { ...harness.map, operations: harness.map.operations.filter((o) => visible.has(o.id)) };
}

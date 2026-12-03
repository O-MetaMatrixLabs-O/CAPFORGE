# MCP bridge (native MCP server)

Implementation: `packages/bridge-mcp` on `@modelcontextprotocol/server` 2.4.0 (spec 2026-07-28 line). Transport: **stdio**.

## Mapping

| Capability Specification | MCP |
| --- | --- |
| Visible operation (granted + permission classes allowed) | one tool, `name = operation.id` (e.g. `jq.eval`) |
| `operation.input` / `operation.output` JSON Schema | `inputSchema` / `outputSchema` (via `fromJsonSchema`) |
| permissions | `annotations.readOnlyHint` (all `read`), `destructiveHint`, `idempotentHint`, `openWorldHint` (`network`) |
| status, permissions, approval need | appended to the tool description |
| successful `InvocationResult` | `structuredContent` + JSON text block; `_meta["capforge/auditId"]` |
| failed `InvocationResult` | `isError: true`, text `CODE: message`, `_meta["capforge/errorCode"]` |
| capability map (filtered) / manifest | resources `capforge://capability-map`, `capforge://package/manifest` |

## Authorization model (v0.1)

The **operator** decides at launch: `--grant` (operation ids), `--allow` (permission classes), `--approve` (pre-approved ops). Every tool call runs its target in the OS sandbox (ADR-0013); the startup line on stderr reports `sandbox required: …` or, with `--no-sandbox` / `CAPFORGE_SANDBOX=off`, a WARNING. A call that cannot be sandboxed returns `SANDBOX_UNAVAILABLE` / `SANDBOX_FAILED` as a tool error.
Ungranted operations are not registered (invisible and uncallable). Operations that policy allows but that could never succeed as configured are not registered either: approval-gated operations that are not pre-approved (`--approve`) and operations that need `--workspace` when none is set. The server instructions and a stderr line list what was left out and why. The handler always calls `Harness.invoke` with
`approved: false`, so approval-requiring operations run only if pre-approved. Every call that reaches the harness is audited with the configured
`--principal`. Calls rejected by the MCP SDK's own input-schema validation never reach the harness and are not audited yet (MCP-4).

## Planned

Streamable HTTP with OAuth 2.1 (spec authorization), per-client principals, elicitation-based approval prompts, prompts,
progress/cancellation, MCP client/broker for external servers with tool-description pinning, conformance tests across
protocol versions.

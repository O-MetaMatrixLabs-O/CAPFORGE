# Model Context Protocol and official SDKs

## Specification

- Repository: `modelcontextprotocol/modelcontextprotocol`. Published schema versions (directory `schema/`): `2024-11-05`, `2025-03-26`, `2025-06-18`, `2025-11-25`, **`2026-07-28` (current)**, `draft`.
- Licensing: the MCP project is transitioning from MIT to **Apache-2.0**; new code/spec contributions are Apache-2.0, documentation CC-BY-4.0 (per SDK `LICENSE` preamble).
- Primitives used by CAPFORGE v0.1: **tools** (with `inputSchema`, `outputSchema`, `structuredContent`, `annotations`: `readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`), **resources** (capability map, manifest), stdio transport.
- Not yet used: prompts, elicitation (planned for in-band approvals), sampling, Streamable HTTP, OAuth-based authorization, subscriptions.

## Official TypeScript SDK

| Line | Packages | Version (2026-11-26) | License | Status |
| --- | --- | --- | --- | --- |
| **v2 (main)** | `@modelcontextprotocol/server`, `@modelcontextprotocol/client` (+ `core`, middleware for Node/Express/Fastify/Hono) | 2.4.0 | Apache-2.0 | Stable line; implements spec 2026-07-28; Node ≥ 20 |
| v1.x | `@modelcontextprotocol/sdk` | 1.32.2 | MIT | Maintenance (bug/security fixes ≥ 6 months after v2 release on 2026-07-27) |

Reviewed commit of `modelcontextprotocol/typescript-sdk`: `5ee54ee30ddc00a914a3d981880f87fdce0e6246` (2026-11-18).

Relevant v2 API facts (from `docs/`):

- `new McpServer({name, version}, {instructions})`, `server.registerTool(name, {title, description, inputSchema, outputSchema, annotations}, handler)`.
- Schemas are **Standard Schema** (Zod v4, Valibot, ArkType) or plain JSON Schema via `fromJsonSchema(doc)` — CAPFORGE uses the latter because operation schemas come from the Capability Specification, not from TypeScript source.
- The SDK validates arguments before the handler and validates `structuredContent` against `outputSchema` before it leaves the server.
- `serveStdio(factory)` from `@modelcontextprotocol/server/stdio`; `Client` + `StdioClientTransport` from `@modelcontextprotocol/client`. stdout is the protocol channel — logs must go to stderr.
- Testing: `createMcpHandler(factory).fetch` for in-process 2026-07-28 coverage; `InMemoryTransport.createLinkedPair()` (2025-era); stdio requires spawning a process. CAPFORGE's acceptance test spawns the real stdio server process.

## Decision

CAPFORGE uses **SDK v2** (`@modelcontextprotocol/server` / `client` 2.4.0) rather than the v1 `@modelcontextprotocol/sdk`
named in the delegation brief: v2 is the current stable line for the current spec, carries an Apache-2.0 license matching
CAPFORGE's, has a much smaller dependency tree (server: `zod` + `core` only, versus express/hono/cors/… in v1), and is
what REA uses. See [ADR-0005](../adr/0005-mcp-sdk-v2.md).

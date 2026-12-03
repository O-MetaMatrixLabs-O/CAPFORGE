# 0005. Use the official MCP TypeScript SDK v2 split packages

- Status: Accepted
- Date: 2026-11-26

## Context
Research: [docs/research/MCP.md](../research/MCP.md). Current spec 2026-07-28. The SDK's main line is v2
(`@modelcontextprotocol/server` / `client` 2.4.0, Apache-2.0); v1 (`@modelcontextprotocol/sdk` 1.32.2, MIT) is in
maintenance.

## Decision
Use `@modelcontextprotocol/server` 2.4.0 for the native server and `@modelcontextprotocol/client` 2.4.0 for tests and
(later) the broker. Tools are registered from Capability Specification JSON Schemas via `fromJsonSchema`, with
`outputSchema`, `structuredContent` and annotations derived from permission classes.

## Alternatives considered
- v1 `@modelcontextprotocol/sdk` (named in the delegation brief): maintenance-only, larger dependency tree (express, hono, cors, …), older spec.
- Hand-rolled JSON-RPC: violates "use supported standard transports"; high risk of protocol drift.

## Consequences
- Pin exact versions; upgrade deliberately with the MCP contract tests in `tests/integration/`.
- Only stdio is served in v0.1; Streamable HTTP + OAuth authorization are Planned (the SDK ships the needed pieces).

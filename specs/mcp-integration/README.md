# MCP integration 0.1

Normative behaviour of the native server is described in [docs/protocols/MCP-BRIDGE.md](../../docs/protocols/MCP-BRIDGE.md)
and verified by `tests/integration/mcp-stdio.test.ts`. Target protocol: MCP 2026-07-28 via the official TypeScript SDK v2.
No proprietary protocol extensions; CAPFORGE metadata travels in standard `_meta` keys prefixed `capforge/`.

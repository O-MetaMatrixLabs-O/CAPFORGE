# Model Context Protocol — Specification, SDK and Registry Audit

**Date checked:** 2026-11-26

## 1. Specification versions
The spec repository (https://github.com/modelcontextprotocol/modelcontextprotocol) contains schema versions `2024-11-05`, `2025-03-26`, `2025-06-18`, `2025-11-25`, **`2026-07-28`** and `draft`. The site navigation (`docs/docs.json`) labels **2026-07-28 as "(latest)"**. Spec: https://modelcontextprotocol.io/specification/2026-07-28

### Key changes in 2026-07-28 (from the official changelog) that affect CAPFORGE design
- **Stateless protocol:** the `initialize` handshake and protocol-level sessions (`Mcp-Session-Id`) are removed; each request carries protocol version and client capabilities in `_meta`. Cross-call state uses explicit server-minted handles passed as tool arguments.
- **`server/discover`** RPC (MUST implement) advertises versions, capabilities and identity.
- **`subscriptions/listen`** replaces the HTTP GET stream and `resources/subscribe` for list-changed notifications.
- **Tasks** moved to an official extension `io.modelcontextprotocol/tasks` (polling `tasks/get`, `tasks/update`).
- **Multi Round-Trip Requests (MRTR)** replace server-initiated requests (sampling/elicitation/roots) with `InputRequiredResult`.
- Results carry a required `resultType`; list/discover results carry `ttlMs` and `cacheScope` caching hints; servers SHOULD return tools in deterministic order.
- `inputSchema`/`outputSchema` may use any JSON Schema 2020-12 keywords.
- Authorization hardening: `iss` validation (RFC 9207), DCR `application_type`, credentials bound to issuing authorization server.
- **Deprecated:** Roots, Sampling, Logging features (SEP-2577).

**Design implication:** CAPFORGE's Bridge should (a) target 2026-07-28 semantics natively — capability state as explicit handles, deterministic tool ordering, JSON Schema 2020-12 for operation contracts, tasks extension for long-running operations, MRTR for approval gates; and (b) remain interoperable with clients still on 2025-11-25 via SDK version negotiation. Whether the official SDK fully supports both must be **tested**, not assumed.

## 2. Official TypeScript SDK
- Repo: https://github.com/modelcontextprotocol/typescript-sdk (docs: https://ts.sdk.modelcontextprotocol.io/v2)
- npm (2026-11-26): `@modelcontextprotocol/server` 2.4.0 and `@modelcontextprotocol/client` 2.4.0 (Apache-2.0); legacy monolithic `@modelcontextprotocol/sdk` 1.32.2 (MIT).
- Licensing: the MCP project states it is "undergoing a licensing transition from the MIT License to the Apache License, Version 2.0"; new code and spec contributions are Apache-2.0; docs CC-BY-4.0.

## 3. Governance
MCP is listed as a project of the **Agentic AI Foundation (AAIF)**, a Linux Foundation-hosted foundation (https://aaif.io, checked 2026-11-26), alongside projects such as goose. AAIF runs working groups including Security & Privacy, Identity & Trust, and Observability & Traceability — relevant venues for CAPFORGE's Capability Specification ideas.

## 4. Registries and catalogs
| Registry | What it is (as observed) | URL |
|---|---|---|
| Official MCP Registry | Community-driven registry service (Go, PostgreSQL), "like an app store for MCP servers"; launched in preview 2025-09-08; API freeze v0.1 announced 2025-10-24. Public API live at `/v0/servers` (HTTP 200 on 2026-11-26). Server metadata uses `server.schema.json` (2025-12-11). | https://github.com/modelcontextprotocol/registry ; https://registry.modelcontextprotocol.io |
| Smithery | MCP server discovery; page title on 2026-11-26: "Smithery · MCP servers, now part of Arcade". | https://smithery.ai |
| Glama | Page title on 2026-11-26 reports "131,368" open-source MCP servers in its registry (self-reported). | https://glama.ai/mcp/servers |
| PulseMCP | Directory of MCP servers, clients, use cases, news. | https://www.pulsemcp.com |
| Docker MCP Catalog | Container-packaged MCP servers; paired with the open-source Docker MCP Gateway (MIT). | https://hub.docker.com/mcp ; https://github.com/docker/mcp-gateway |
| awesome-mcp-servers | Curated list. | https://github.com/punkpeye/awesome-mcp-servers |
| Reference servers | Official reference implementations. | https://github.com/modelcontextprotocol/servers |

**Implication:** CAPFORGE should **publish to** and **consume from** the official registry format (`server.json`) rather than invent a competing server registry. CAPFORGE's own registry is about *capability packages* (operations + evidence + validation), a different unit than *server listings*.

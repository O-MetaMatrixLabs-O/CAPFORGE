# CAPFORGE Competitive and Adjacent Landscape

**Date checked:** 2026-11-26 · **Method:** Primary pages and GitHub repositories opened on the date above. Figures in this document (stars, catalogue sizes) are **self-reported by the vendor/project or read from the GitHub API** on that date; they are context, not CAPFORGE claims. Nothing here asserts that CAPFORGE is "first" at anything.

## 1. Summary
The space between "AI agent" and "software it needs to operate" is crowded and moving fast. Three broad approaches exist today:

1. **Curated/hand-built connector catalogues** (Zapier MCP, Composio, Pipedream MCP, Smithery/Arcade, Docker MCP Catalog) — large breadth, built and maintained by people for popular SaaS APIs.
2. **Generators from an existing machine-readable contract** (OpenAPI → SDK/MCP: OpenAPI Generator, FastMCP's OpenAPI integration, Speakeasy, Stainless) — high fidelity *when a spec exists*.
3. **Agent-driven understanding of software without a contract** (REA for reverse engineering; CLI-Anything for harness authoring; GUI/browser agents like Playwright MCP) — reaches long-tail and local software, but outputs are agent-authored and validation is uneven.

**Where CAPFORGE can make a meaningful architectural contribution (to be demonstrated, not assumed):** a shared, machine-checkable **Capability Specification** that sits *between* approaches 2–3 and distribution channels — recording operations, schemas, side effects, permissions, evidence, confidence and validation status — and a runtime that executes one implementation across MCP/CLI/SDK under one policy engine. Several products already cover parts of this (gateways cover policy; registries cover distribution; generators cover OpenAPI). CAPFORGE's bet is on the *combination* plus explicit evidence/validation, and it must prove that bet with working software.

## 2. Landscape table

### 2.1 MCP registries and catalogues
| Name | What it does (as observed) | Licence / model | Overlap with CAPFORGE | Distinction for CAPFORGE |
|---|---|---|---|---|
| **Official MCP Registry** (https://registry.modelcontextprotocol.io, https://github.com/modelcontextprotocol/registry) | Community registry of MCP *server listings*; `server.json` metadata; public API (`/v0/servers`). Preview since 2025-09; API freeze v0.1 (2025-10-24). | Open source (MIT→Apache-2.0 transition) | Distribution/discovery of servers | CAPFORGE should **publish into** it, not compete. CAPFORGE packages describe operations + evidence, not just server endpoints. |
| **Smithery** (https://smithery.ai) | MCP server discovery/hosting; site title says "now part of Arcade". | Commercial | Discovery, hosting | Hand-authored servers; CAPFORGE focuses on generating/validating capabilities. |
| **Glama** (https://glama.ai/mcp/servers) | Registry; title claims 131,368 open-source MCP servers. | Commercial | Discovery | Same as above. |
| **PulseMCP** (https://www.pulsemcp.com) | Directory of servers, clients, news. | Commercial | Discovery | — |
| **Docker MCP Catalog + MCP Gateway** (https://hub.docker.com/mcp, https://github.com/docker/mcp-gateway, MIT) | Containerised MCP servers and a gateway CLI plugin. | OSS gateway + commercial hub | Isolation, aggregation | Strong prior art for container isolation; CAPFORGE could *use* containers similarly. |

### 2.2 AI integration platforms (managed connectors)
| Name | Observed claim | Overlap | Distinction |
|---|---|---|---|
| **Zapier MCP** (https://zapier.com/mcp) | "Connect AI tools to 9,000 apps"; auth and permissions managed by Zapier. | Agent→app actions | Hosted, curated SaaS actions; not local/undocumented software or binaries. |
| **Composio** (https://composio.dev; SDK https://github.com/ComposioHQ/composio, MIT) | Site: "2,000+ apps"; repo: "1000+ toolkits, tool search, context management, authentication, and a sandboxed workbench". | Toolkits, auth, sandbox | Curated toolkits for SaaS; CAPFORGE targets generated capabilities with evidence. |
| **Pipedream MCP** (https://mcp.pipedream.com) | "MCP servers for more than 3,000 APIs with 10,000 prebuilt tools." | Same | Same |
| **IBM ContextForge** (https://github.com/IBM/mcp-context-forge, Apache-2.0) | "AI Gateway, registry, and proxy… in front of any MCP, A2A, or REST/gRPC APIs… centralized discovery, guardrails and management." | **High** overlap with CAPFORGE's Bridge (broker, registry, guardrails) | CAPFORGE should evaluate integrating with or learning from it before building a broker from scratch. |
| **Microsoft MCP Gateway** (https://github.com/microsoft/mcp-gateway, MIT) | Reverse proxy & lifecycle management for MCP servers in Kubernetes. | Broker | K8s-centric; CAPFORGE starts single-process/local. |

### 2.3 Generators from existing contracts
| Name | Observed | Overlap | Distinction |
|---|---|---|---|
| **OpenAPI Generator** (https://openapi-generator.tech, Apache-2.0) | SDKs/server stubs/docs from OpenAPI v2/v3. | Multi-interface generation | Requires a spec; no discovery, no validation evidence. |
| **FastMCP** (https://gofastmcp.com, https://github.com/PrefectHQ/fastmcp, Apache-2.0) | Pythonic MCP server/client framework with an OpenAPI integration; v4 advertised for the new protocol. | OpenAPI→MCP | Candidate dependency/benchmark; CAPFORGE's spec could *emit* to FastMCP-style servers. |
| **Speakeasy** (https://www.speakeasy.com), **Stainless** (https://www.stainless.com) | Commercial SDK (and MCP) generation from API specs. | Same | Same |

### 2.4 API discovery from traffic
| Name | Observed | Relevance |
|---|---|---|
| **mitmproxy2swagger** (https://github.com/alufers/mitmproxy2swagger) | "Automagically reverse-engineer REST APIs via capturing traffic." | Proven technique for undocumented APIs → OpenAPI; a candidate CAPFORGE analysis provider. |
| **Postman** (https://www.getpostman.com), **Insomnia** (https://github.com/Kong/insomnia) | API clients/collections. | Sources of semi-structured API knowledge to import. |
| **Akto** (https://www.akto.io) | API discovery and security testing. | Security-oriented discovery. |

### 2.5 Reverse-engineering frameworks
| Name | Licence | Relevance |
|---|---|---|
| **Ghidra** (https://github.com/NationalSecurityAgency/ghidra) | Apache-2.0 | Primary open native-analysis provider; already used by REA. |
| **radare2** (https://github.com/radareorg/radare2) / **Rizin** (https://github.com/rizinorg/rizin, LGPL-3.0) | LGPL family | Scriptable CLI RE; subprocess use avoids linking obligations. |
| **JADX** (https://github.com/skylot/jadx) | Apache-2.0 | Android/DEX decompilation. |
| **Frida** (https://github.com/frida/frida) | wxWindows-style licence (verify before use) | Dynamic instrumentation (authorized targets only). |
| **GhidraMCP** (https://github.com/LaurieWired/GhidraMCP) | Apache-2.0 | Ghidra exposed over MCP. |
| **REA** (https://github.com/morluto/rea) | MIT | Multi-provider RE over MCP/CLI with evidence records (see research/REA-verification-and-audit.md). |

### 2.6 CLI harness generators / agent-accessible interfaces
| Name | Relevance |
|---|---|
| **CLI-Anything** (https://github.com/HKUDS/CLI-Anything, Apache-2.0) | Agent-authored CLI harnesses for 69+ apps with real-backend tests; closest methodological ancestor for CAPFORGE harness generation. |
| **Playwright MCP** (https://github.com/microsoft/playwright-mcp, Apache-2.0) | Browser control via accessibility tree — the generic fallback when no structured interface exists. |

### 2.7 Agent orchestration (consumers, not competitors)
LangGraph (https://github.com/langchain-ai/langgraph, MIT), CrewAI (https://github.com/crewAIInc/crewAI, MIT), Microsoft AutoGen (https://github.com/microsoft/autogen), mcp-use (https://github.com/mcp-use/mcp-use, MIT). These consume tools; CAPFORGE would be a *tool supplier* to them via MCP.

### 2.8 Workflow automation and plugin ecosystems
n8n (https://n8n.io — "fair-code", 400+ integrations), Activepieces (https://github.com/activepieces/activepieces — "~400 MCP servers"). Hand-built integration nodes; potential distribution targets.

## 3. Honest assessment
- **Breadth for popular SaaS is a solved-enough problem commercially.** CAPFORGE should not compete on connector counts.
- **Gateways/brokers exist** (ContextForge, Docker, Microsoft). CAPFORGE's broker should be minimal and standards-based, or integrate an existing one.
- **Open gap (hypothesis to test):** long-tail, local, open-source and undocumented software where no OpenAPI spec exists, combined with *machine-checkable* evidence of what each generated operation does, what it touches, and whether it passed validation. REA produces evidence but not executable contracts; CLI-Anything produces executable harnesses but no machine-readable contract or uniform permission model.
- **Risk:** large vendors (or REA/CLI-Anything themselves) could add the same layer. CAPFORGE's defensibility would come from spec quality, validation rigor and community adoption, not secrecy.

## 4. Positioning statement (draft, non-superlative)
> CAPFORGE is an open-core toolkit that turns analysis of a software target into a validated, permission-classified Capability Package that can be served over MCP, CLI and SDKs from one implementation. It builds on existing reverse-engineering tools, harness methodologies and the MCP standard rather than replacing them.

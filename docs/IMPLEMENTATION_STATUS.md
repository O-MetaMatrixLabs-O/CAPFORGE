# Implementation Status Matrix

<!-- GENERATED from docs/implementation-status.json by scripts/render-docs.ts. Do not edit by hand. -->

Last updated: 2026-12-03. The same data is served live at `GET /api/status` and shown in the Forge dashboard.

## Legend

| Status | Meaning |
| --- | --- |
| Planned | Designed or listed; no code. |
| In research | Being investigated; no committed design. |
| In development | Partial code exists; not usable end to end. |
| Implemented | Code exists and is usable; automated coverage incomplete. |
| Tested | Implemented with automated tests passing in CI. |
| Verified | Tested AND exercised against a real target application (not mocks) in CI. |
| Deferred | Intentionally postponed; rationale recorded. |
| Unsupported | Out of scope or not achievable as specified. |

## Matrix

| Area | Feature | Status | Where |
| --- | --- | --- | --- |
| Discovery | Local CLI target intake (PATH resolution, realpath, sha256 pin) | **Verified** | `packages/engine/src/intake.ts` |
| Discovery | Inspection: --version/--help probes with evidence + provenance | **Verified** | `packages/engine/src/inspect.ts` |
| Discovery | GitHub/Git repository targets | **Planned** | — |
| Discovery | APK / PE / ELF / macOS binary targets (via REA integration) | **In research** | `docs/research/REA.md` |
| Discovery | Web apps and undocumented APIs | **Planned** | — |
| Discovery | HTTP/OpenAPI targets (Phase I candidate: self-hosted Gitea) | **In research** | `docs/research/phase1/targets.md` |
| Discovery | Existing MCP servers as targets | **In research** | `docs/research/phase1/targets.md` |
| Discovery | Hardware / IoT interfaces | **Deferred** | `ROADMAP.md` |
| Discovery | Inspection: additional probes (e.g. sqlite3 .help) with evidence + provenance | **Verified** | `packages/engine/src/inspect.ts` |
| Discovery | Help parser: sqlite3-style single-dash long options (-readonly, -safe, …) | **Tested** | `packages/engine/src/inspect.ts` |
| Reverse engineering | Pluggable analysis-engine interface (REA as provider) | **Planned** | `engines/README.md` |
| Reverse engineering | Static/dynamic binary analysis | **Planned** | — |
| Harness | Declarative argv-template harness runtime (no shell, typed I/O, timeouts) | **Verified** | `packages/engine/src/harness.ts` |
| Harness | Profile-guided synthesis (operations offered only if options observed) | **Verified** | `packages/engine/src/synthesize.ts` |
| Harness | Automatic profile generation from help/man/docs (no human-written profile) | **In research** | `docs/research/phase1/` |
| Harness | Stateful sessions / undo (CLI-Anything style) | **Planned** | — |
| Harness | sqlite3 adapter (read / write / schema / destructive) against the real CLI | **Verified** | `adapters/sqlite3` |
| Harness | Fail-closed SQL statement classification (lexer + EXPLAIN opcodes) | **Verified** | `packages/engine/src/sql-classify.ts` |
| Compiler | Capability Specification v0.1 (Zod + JSON Schema export) | **Tested** | `packages/capability-spec` |
| Compiler | Capability Package compile + sha256 integrity verification | **Verified** | `packages/engine/src/compiler.ts` |
| Compiler | Validation against the real target; inferred -> verified promotion | **Verified** | `packages/engine/src/validate.ts` |
| Compiler | Package signing (Sigstore/minisign) | **Planned** | `docs/adr/0008-package-integrity-and-signing.md` |
| Compiler | Generated CLI / TypeScript SDK / Python SDK per package | **Planned** | — |
| MCP | Native MCP server (stdio) exposing package operations via shared harness | **Verified** | `packages/bridge-mcp` |
| MCP | Tool discovery, structured output, annotations, capability filtering | **Verified** | `tests/integration/mcp-stdio.test.ts` |
| MCP | Resource discovery (capability map, manifest) | **Tested** | `packages/bridge-mcp/src/index.ts` |
| MCP | Prompts | **Planned** | — |
| MCP | Streamable HTTP transport + OAuth authorization | **Planned** | — |
| MCP | MCP client / broker for external servers | **Planned** | — |
| MCP | In-band approval via elicitation | **Planned** | — |
| Registry | Local file registry: install/list/search/get/remove(confirm) | **Tested** | `packages/registry` |
| Registry | Remote/private registries, access control, dependency resolution | **Planned** | — |
| Security | Deny-by-default policy, permission classes, approval gates | **Tested** | `packages/engine/src/policy.ts` |
| Security | Process sandbox: no shell, minimal env, scratch cwd, timeout, output cap, prlimit | **Tested** | `packages/engine/src/sandbox.ts` |
| Security | Executable hash pinning (refuse on mismatch) | **Tested** | `packages/engine/src/harness.ts` |
| Security | Hash-chained JSONL audit log with redacted argv | **Tested** | `packages/engine/src/audit.ts` |
| Security | Container / namespace isolation, network egress control | **Planned** | `docs/adr/0007-sandbox-strategy.md, docs/research/phase1/phase1-roadmap.md` |
| Security | SBOM generation and dependency audit in CI (SBOM uploaded as a CI artifact; no local command) | **Implemented** | `.github/workflows/ci.yml` |
| Security | Workspace path confinement for database file inputs | **Tested** | `packages/engine/src/workspace-path.ts` |
| Security | jq filter guard: module/file builtins (import, include, modulemeta, get_search_list, input_filename) rejected; stopgap, not filesystem isolation | **Tested** | `packages/engine/src/jq-filter.ts` |
| Control plane | Fastify API (localhost): targets, packages, invoke, audit, status | **Tested** | `apps/server` |
| Control plane | REST refuses approval-gated operations (no caller-set approval; no approval flow yet) | **Tested** | `apps/server/src/app.ts` |
| Control plane | API authentication / multi-user | **Planned** | — |
| Control plane | Database (SQLite/PostgreSQL via Drizzle) | **Deferred** | `docs/adr/0004-persistence.md` |
| Dashboard | Forge Overview (real data from API) | **Implemented** | `apps/forge` |
| Dashboard | Target Discovery, RE Workspace, Harness Workspace, Graph Explorer, MCP Gateway, Registry UI, Execution Monitor, Security Center, Package Mgmt, Settings | **Planned** | `apps/forge` |
| Integrations | EIDOLON adapter | **Planned** | — |
| Research | NSF SBIR Phase I research design (discovery vs capability generation) | **In research** | `docs/research/phase1/` |

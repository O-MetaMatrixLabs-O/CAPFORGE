# Implementation Status Matrix

<!-- GENERATED from docs/implementation-status.json by scripts/render-docs.ts. Do not edit by hand. -->

Last updated: 2026-12-27. The same data is served live at `GET /api/status` and shown in the Forge dashboard.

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
| Harness | Fail-closed SQL statement classification (lexer + EXPLAIN plan analysis with ephemeral-cursor tracking; every refusal says why; SQL_ERROR vs SQL_REJECTED) | **Verified** | `packages/engine/src/sql-classify.ts, tests/helpers/sql-corpus.ts` |
| Compiler | Capability Specification v0.1 (Zod + JSON Schema export) | **Tested** | `packages/capability-spec` |
| Compiler | Capability Package compile + sha256 integrity verification | **Verified** | `packages/engine/src/compiler.ts` |
| Compiler | Validation against the real target; inferred -> verified promotion | **Verified** | `packages/engine/src/validate.ts` |
| Compiler | Package signing (Sigstore/minisign) | **Planned** | `docs/adr/0008-package-integrity-and-signing.md` |
| Compiler | Generated CLI / TypeScript SDK / Python SDK per package | **Planned** | — |
| MCP | Native MCP server (stdio) exposing package operations via shared harness | **Verified** | `packages/bridge-mcp` |
| MCP | Tool discovery, structured output, annotations, capability filtering | **Verified** | `tests/integration/mcp-stdio.test.ts` |
| MCP | Resource discovery (capability map, manifest) | **Tested** | `packages/bridge-mcp/src/index.ts` |
| MCP | Tools that can never succeed (approval-gated but not pre-approved, workspace needed but absent) are not offered; reasons are in the server instructions | **Tested** | `tests/integration/mcp-availability.test.ts` |
| MCP | Prompts | **Planned** | — |
| MCP | Streamable HTTP transport + OAuth authorization | **Planned** | — |
| MCP | MCP client / broker for external servers | **Planned** | — |
| MCP | In-band approval via elicitation | **Planned** | — |
| Registry | Local file registry: install/list/search/get/remove(confirm); locked, atomic index and installs; latest = highest semver | **Tested** | `packages/registry` |
| Registry | Remote/private registries, access control, dependency resolution | **Planned** | — |
| Security | Deny-by-default policy, permission classes, approval gates | **Tested** | `packages/engine/src/policy.ts` |
| Security | Process hygiene (inside the OS sandbox): no shell, minimal env, scratch cwd, timeout, output cap, prlimit | **Tested** | `packages/engine/src/sandbox.ts` |
| Security | Executable hash pinning (refuse on mismatch) | **Tested** | `packages/engine/src/harness.ts` |
| Security | Hash-chained JSONL audit log with redacted argv; safe for several processes sharing one file (file lock + tail re-read; fails closed on a corrupt tail) | **Tested** | `packages/engine/src/audit.ts, packages/engine/src/file-lock.ts` |
| Security | OS sandbox (bubblewrap) for every target process on Linux x86_64: minimal read-only filesystem, no network, pid/ipc/uts/user/mount namespaces, cap-drop, seccomp denylist, in-sandbox prlimit incl. process cap; fail closed (SANDBOX_UNAVAILABLE / SANDBOX_FAILED); escape corpus | **Tested** | `packages/engine/src/sandbox/, tests/sandbox/, docs/adr/0013-os-sandbox-bubblewrap.md` |
| Security | OS sandbox on Linux aarch64 (Raspberry Pi 64-bit): seccomp table checked against kernel headers only, never run on ARM hardware | **Implemented** | `packages/engine/src/sandbox/seccomp.ts` |
| Security | OS sandbox on macOS and 32-bit ARM (calls are refused unless CAPFORGE_SANDBOX=off) | **Planned** | `docs/adr/0013-os-sandbox-bubblewrap.md` |
| Security | Per-call sandbox report in audit records (provider, isolated, network, seccomp, mounts) | **Tested** | `packages/engine/src/harness.ts, packages/capability-spec/src/index.ts` |
| Security | Network egress allowlist for the network permission class (currently shares the host network) | **Planned** | `docs/adr/0013-os-sandbox-bubblewrap.md` |
| Security | Additional isolation providers (nsjail cgroup limits, gVisor, Landlock fallback, seccomp allowlist) | **Planned** | `docs/adr/0013-os-sandbox-bubblewrap.md` |
| Security | SBOM generation and dependency audit in CI (SBOM uploaded as a CI artifact; no local command) | **Implemented** | `.github/workflows/ci.yml` |
| Security | Test coverage measured in CI with v8 (informational; no threshold yet) | **Implemented** | `vitest.config.ts, scripts/coverage-summary.ts` |
| Security | Workspace path confinement for database file inputs | **Tested** | `packages/engine/src/workspace-path.ts` |
| Security | jq filter guard: module/file builtins (import, include, modulemeta, get_search_list, input_filename) rejected; stopgap, not filesystem isolation | **Tested** | `packages/engine/src/jq-filter.ts` |
| Control plane | Fastify API (localhost): targets, packages, invoke, audit, status | **Tested** | `apps/server` |
| Control plane | REST refuses approval-gated operations (no caller-set approval; no approval flow yet) | **Tested** | `apps/server/src/app.ts` |
| Control plane | Parallel package builds are serialized under a registry lock (unique versions); harness cache follows the latest installed version | **Tested** | `apps/server/src/reliability.test.ts` |
| Control plane | sqlite3 works over REST out of the box (per-package seeded workspace, demo.db) | **Tested** | `apps/server/src/reliability.test.ts` |
| Control plane | Bad JSON, wrong content type, oversized body and unknown routes return 400/415/413/404 with stable error codes | **Tested** | `apps/server/src/errors.test.ts` |
| Control plane | API authentication / multi-user | **Planned** | — |
| Control plane | Database (SQLite/PostgreSQL via Drizzle) | **Deferred** | `docs/adr/0004-persistence.md` |
| Dashboard | Overview, Packages (+ package detail), Activity (audit log with hash-chain verdict, filters) and Status pages: read-only, real data from the API, honest empty/error states, CSP + security headers, favicon, keyboard focus | **Tested** | `apps/forge, e2e/` |
| Dashboard | Dashboard end-to-end tests (Playwright, Chromium on Linux CI): every page, empty / tampered-log / API-down states, headers, layout widths | **Tested** | `e2e/, .github/workflows/ci.yml` |
| Dashboard | Browser verification on Windows and macOS (the dashboard is built and unit-tested there but no browser test runs) | **Planned** | — |
| Dashboard | Target Discovery, RE Workspace, Harness Workspace, Graph Explorer, MCP Gateway manager, Security Center, Package management (install/remove), Settings (listed collapsed as Planned; no backend yet) | **Planned** | `apps/forge` |
| Dashboard | Running a tool or approving a call from the UI (there is no approval flow; the dashboard is read-only) | **Planned** | — |
| Integrations | EIDOLON adapter | **Planned** | — |
| Research | NSF SBIR Phase I research design (discovery vs capability generation) | **In research** | `docs/research/phase1/` |
| CLI | `capforge` command: doctor, forge (jq, sqlite3), serve, mcp-config, list, inspect, demo; friendly errors, documented exit codes | **Verified** | `apps/cli, docs/cli/README.md` |
| CLI | Two-target demo (jq + sqlite3: discover, validate, package, serve over MCP stdio, call, audit); idempotent | **Verified** | `apps/cli/src/commands/demo.ts, tests/integration/cli-e2e.test.ts` |
| CLI | Forge for arbitrary CLIs (generic discovery; only reviewed adapters jq and sqlite3 are supported) | **Planned** | — |
| CLI | Rebind a package to another machine's binary (packages pin an absolute path + sha256 per machine; registry index is relocatable) | **Planned** | `docs/cli/README.md` |
| CLI | Published npm package / installer for `capforge` | **Planned** | — |
| Platform | Windows: CLI, engine paths and demo run with the sandbox explicitly off (tested on the GitHub windows-latest runner; no real user machine) | **Tested** | `.github/workflows/ci.yml (windows job)` |
| Platform | Windows OS sandbox: per-run AppContainer + Job Object (no capabilities unless network; 32 processes, memory, CPU time, kill-on-close; fail closed). First slice: files readable by ALL APPLICATION PACKAGES stay readable, host ACLs are changed during a call, no syscall filter (ADR-0015). Tested on the GitHub windows-latest runner only | **Tested** | `packages/engine/src/sandbox/appcontainer.ts, tests/sandbox/windows-escape.test.ts, docs/adr/0015-windows-sandbox-appcontainer.md` |
| Platform | Windows: jq and sqlite3 from Chocolatey inside the Windows sandbox (Chocolatey .exe shims are resolved to the real executable at intake, which is pinned; DLLs imported from next to the executable are granted) | **Tested** | `packages/engine/src/sandbox/chocolatey-shim.ts, packages/engine/src/sandbox/pe-imports.ts, tests/sandbox/windows-escape.test.ts, docs/adr/0015-windows-sandbox-appcontainer.md` |
| Platform | Windows sandbox on Windows 10/11 desktops, ARM64, as a standard (non-admin) user | **Planned** | `docs/adr/0015-windows-sandbox-appcontainer.md` |
| Platform | Windows sandbox: concurrent calls serialize ACL changes with a named mutex, and leftovers of crashed calls (per-run profile, ACL grants, scratch directory) are recorded in lease files and removed by a sweep at the next sandboxed call and by doctor. Tested on the GitHub windows-latest runner only | **Tested** | `packages/engine/src/sandbox/windows-leases.ts, packages/engine/src/sandbox/windows/capforge-winsandbox.cs, tests/sandbox/windows-escape.test.ts, docs/adr/0015-windows-sandbox-appcontainer.md` |
| Platform | macOS: CLI and engine untested; no sandbox | **Unsupported** | `docs/adr/0014-windows-sandbox-research.md` |

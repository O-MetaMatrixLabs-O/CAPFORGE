# Task lists by engineering discipline

Independent lists so work can proceed in parallel without editing the same files. Each item names its primary paths.
IDs are stable; convert to GitHub issues when the team grows.

## Architecture (owner paths: `packages/capability-spec`, `specs/`, `docs/adr`)
- ARCH-1 Spec v0.2: execution kinds `http-api`, `mcp-proxy`, `library`; file inputs via sandbox workspace.
- ARCH-2 Versioning policy for the spec (semver, migration functions, compatibility tests).
- ARCH-3 ADR: profile generation approach (heuristic + LLM-assisted, data-only output, validation gate).
- ARCH-4 Define `AuthorizationRecord` for analyse-vs-operate consent per target.

## Systems / Execution (`packages/engine`)
- SYS-1 `ExecutionProvider` implementations: bubblewrap (no network, read-only binds) — done 2026-12-03 (ADR-0013); rootless Podman/Docker, gVisor, nsjail (cgroup limits), Landlock fallback, egress allowlist for the `network` class, run on aarch64 hardware — open.
- SYS-2 Concurrency limits and per-principal quotas in the harness.
- SYS-3 Execute from a pinned copy/bind to close the hash→exec TOCTOU window.
- SYS-4 Stateful sessions (CLI-Anything-style project state) as an execution kind.

## Reverse engineering (`engines/`)
- RE-1 `engines/rea`: launch pinned `rea-agents` as external MCP server in the sandbox; map REA Evidence → CCS Evidence.
- RE-2 Man-page and `--help` corpus parser improvements (single-space separators, subcommands) with fixture tests from ≥ 20 CLIs.
- RE-3 Target-kind detection (ELF/PE/Mach-O/APK/OCI/source repo) feeding engine selection.

## Harness generation (`adapters/`, `packages/engine/src/synthesize.ts`)
- HAR-1 ~~sqlite3 adapter (read/write/destructive on a scratch database; destructive gating end to end).~~ Done — see `adapters/sqlite3`, ADR-0012.
- HAR-2 Automatic profile generation from help/man for ≥ 3 CLIs; measure validation pass rate.
- HAR-3 Validation case generation (property-based where possible).

## Protocol / MCP (`packages/bridge-mcp`)
- MCP-1 Streamable HTTP transport via `@modelcontextprotocol/fastify` + OAuth resource-server checks.
- MCP-2 Elicitation-based approval flow for approval-required operations.
- MCP-3 MCP client/broker: connect, inspect, pin tool descriptions, aggregate, filter.
- MCP-4 Audit rejected-schema calls (wrap validation or use low-level handler).
- MCP-5 Conformance tests for 2025-11-25 and 2026-07-28 clients.

## Platform / Control plane (`apps/server`, `packages/registry`)
- PLAT-1 SQLite persistence with Drizzle (ADR-0004 revisit).
- PLAT-2 API authentication (local token first, then OIDC).
- PLAT-3 Registry export/import archives; remote registry protocol draft.

## UX (`apps/forge`)
- UX-1 Target Discovery and Capability Graph Explorer backed by `/api/targets/:id`.
- UX-2 Execution Monitor (audit stream with filters) and Security Center (policies, approvals).
- UX-3 Playwright E2E with loading/error/empty states.

## Security (`THREAT_MODEL.md`, `docs/security`, CI)
- SEC-1 Package signing (Sigstore/minisign) and verification on install.
- SEC-2 Audit head anchoring + rotation.
- SEC-3 Fuzz argv builder and schema boundaries. (Egress/escape tests for SYS-1 exist: `tests/sandbox/`.)
- SEC-4 ~~Enable secret scanning / Dependabot alerts on the repository (owner setting).~~ Dependabot alerts and security updates are on. Native GitHub secret scanning and private vulnerability reporting are unavailable on this private personal repo; CI uses pinned gitleaks, and reports go by direct message to @O-MetaMatrixLabs-O until the repo is public (owner approval required).

## Technical writing (`docs/`)
- DOC-1 Keep whitepaper status labels synchronized with `docs/implementation-status.json` at each milestone.
- DOC-2 Adapter authoring guide with a worked example.

## Product / Business development (`docs/business`, `docs/funding`)
- BIZ-1 Confirm SBIR eligibility facts with the owner (ownership, PI employment) before a Project Pitch.
- BIZ-2 Pilot-demonstration script based on `pnpm demo`.
- BIZ-3 Revisit open-core packaging after M3.

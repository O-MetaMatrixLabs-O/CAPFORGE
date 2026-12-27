# Roadmap

Milestones have **measurable exit criteria**. Dates are targets for a small team and will be re-planned at each review;
they are not commitments. Status values match the [implementation status matrix](docs/IMPLEMENTATION_STATUS.md).
The financial/operational view is in [docs/funding/G-12-month-roadmap.md](docs/funding/G-12-month-roadmap.md).

| Milestone | Scope (mandate phases) | Exit criteria (all must hold) | Status |
| --- | --- | --- | --- |
| **M0 Foundations** | Phase 0 | Repo, ADRs ≥ 10, threat model, REA/CLI-Anything/MCP research, license review, CI green | **Done** (2026-11-26) |
| **M1 Vertical slice** | Phase 1 + slices of 2–6 | One real app (jq) forged end to end; external MCP client lists + invokes ≥ 1 verified op; audit record; tests on Node 22 + 24 in CI | **Done — verified in CI** (see PR #1) |
| **M2 Discovery & generation** (target Q1 2027) | Phases 2–3 | (a) 2nd and 3rd adapters (sqlite3 with destructive-op gating on real data; one HTTP API target); (b) automatic profile generation for ≥ 3 CLIs from help/man with ≥ 80 % of generated operations passing validation unedited; (c) REA engine provider returning Evidence for ≥ 2 artifact types; (d) SQLite persistence (ADR-0004) | **In development** — sqlite3 adapter (HAR-1) is implemented and merged ([PR #2](https://github.com/O-MetaMatrixLabs-O/CAPFORGE/pull/2)); HTTP API target, auto-generation, REA engine, and persistence remain Planned |
| **M3 Isolation & trust** (target Q2 2027) | Phase 6 | (a) bubblewrap execution provider with network denied by default, verified by egress/escape tests (**done 2026-12-03**, ADR-0013; Linux x86_64 tested, aarch64 untested on hardware), rootless container / gVisor provider (Planned); (b) signed packages (Sigstore or minisign) verified on install; (c) API authentication; (d) audit anchoring; (e) zero high/critical `pnpm audit` findings; (f) LGPL `sharp` handled for distributions | Planned; **Windows sandbox**: first slice (AppContainer + Job Object, CI-tested on windows-latest only; gaps listed in [ADR-0015](docs/adr/0015-windows-sandbox-appcontainer.md): non-minimal filesystem, no syscall filter; Chocolatey shims resolved since 2026-12-27); Windows is prioritised over macOS |
| **M4 MCP infrastructure** (target Q2 2027) | Phase 5 | (a) Streamable HTTP + OAuth per MCP 2026-07-28 authorization spec; (b) MCP client/broker aggregating ≥ 2 external servers with tool-description pinning; (c) elicitation-based approvals; (d) MCP conformance tests passing for 2025-11-25 and 2026-07-28 clients | Planned |
| **M5 Distribution** (target Q3 2027) | Phases 4, 8 | Generated CLI + TypeScript SDK per package; Python SDK; remote registry with search/versioning; ≥ 5 published verified packages | Planned |
| **M6 Forge UX** (target Q3 2027) | Phase 1 UI | The 11 dashboard modules each backed by real endpoints, with loading/error/empty states and Playwright E2E coverage | Planned (Overview only today) |
| **M7 EIDOLON adapter** | Phase 7 | EIDOLON discovers, inspects schemas, invokes with approval and tracks versions through the public CAPFORGE MCP/REST surfaces; CAPFORGE runs without EIDOLON | Planned |
| **M8 Public alpha** | Phase 8 | Owner-approved public release, docs site, contribution model exercised by ≥ 1 external contributor | Planned — requires owner approval |

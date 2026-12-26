# Architecture Decision Records

Format: lightweight [MADR](https://adr.github.io/madr/)-style. One decision per file, numbered, never deleted — superseded
records are marked and linked. New ADRs start from [template.md](template.md).

| # | Decision | Status |
| --- | --- | --- |
| [0001](0001-modular-monolith-three-planes.md) | Three planes as packages in one deployable (modular monolith) | Accepted |
| [0002](0002-license-apache-2.md) | License CAPFORGE core under Apache-2.0 | Accepted |
| [0003](0003-technology-stack.md) | Technology stack: Node 22/24, TypeScript 6, pnpm, Fastify 5, Next.js 16, Vitest, Biome | Accepted |
| [0004](0004-persistence.md) | Defer the relational database; file + JSONL state for v0.1 | Accepted (revisit at M2) |
| [0005](0005-mcp-sdk-v2.md) | Use the official MCP TypeScript SDK v2 split packages | Accepted |
| [0006](0006-vertical-slice-target-jq.md) | jq as the first-milestone target | Accepted |
| [0007](0007-sandbox-strategy.md) | Process-level sandbox now, pluggable isolation providers next | Accepted; "next" part superseded by 0013 |
| [0008](0008-package-integrity-and-signing.md) | Capability Package layout; sha256 integrity now, signatures later | Accepted |
| [0009](0009-declarative-harness.md) | Harnesses are declarative operation specs interpreted by one runtime | Accepted |
| [0010](0010-audit-log.md) | Hash-chained JSONL audit log with digests, not payloads | Accepted |
| [0011](0011-no-build-step-type-stripping.md) | Run TypeScript sources directly via Node type stripping | Accepted |
| [0012](0012-sql-statement-classification.md) | Fail-closed SQL statement classification for sqlite3 | Accepted |
| [0013](0013-os-sandbox-bubblewrap.md) | OS sandbox for every target process: bubblewrap first, fail closed | Accepted |
| [0014](0014-windows-sandbox-research.md) | Windows sandbox research notes (AppContainer, Job Objects, Windows Sandbox, WSL2) | Superseded in part by 0015 |
| [0015](0015-windows-sandbox-appcontainer.md) | Windows OS sandbox: per-run AppContainer + Job Object (first slice; gaps listed) | Accepted |

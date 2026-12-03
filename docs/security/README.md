# Security

- Threat model: [../../THREAT_MODEL.md](../../THREAT_MODEL.md)
- Reporting: [../../SECURITY.md](../../SECURITY.md)
- Sandbox decisions: [ADR-0007](../adr/0007-sandbox-strategy.md), [ADR-0013](../adr/0013-os-sandbox-bubblewrap.md) (OS sandbox); package integrity: [ADR-0008](../adr/0008-package-integrity-and-signing.md); audit: [ADR-0010](../adr/0010-audit-log.md)

## Controls index (v0.1)

| Control | Code | Test |
| --- | --- | --- |
| No-shell process execution, minimal env, scratch cwd, timeout, output cap, prlimit | `packages/engine/src/sandbox.ts` | `sandbox.test.ts` |
| OS sandbox (bubblewrap): minimal ro filesystem, no network, namespaces, cap-drop, seccomp denylist, in-sandbox process cap; fail closed | `packages/engine/src/sandbox/` | `tests/sandbox/escape.test.ts`, `tests/sandbox/policy.test.ts` |
| Workspace ro/rw and network per permission class; sandbox report in every audit record | `harness.ts#sandboxScope` | `tests/sandbox/policy.test.ts` |
| Deny-by-default grants, permission classes, approval gates | `packages/engine/src/policy.ts` | `policy-audit.test.ts` |
| Input/output JSON Schema validation, input size cap | `packages/engine/src/harness.ts` | `harness.test.ts` |
| Executable sha256 pin | `harness.ts#verifyExecutable` | `harness.test.ts` |
| Artifact sink path safety, no overwrite | `harness.ts#writeArtifact` | `harness.test.ts`, jq validation cases |
| Package integrity (checksums, unlisted files, symlinks) | `packages/engine/src/compiler.ts#loadPackage` | `compiler.test.ts` |
| Hash-chained audit, redacted argv | `packages/engine/src/audit.ts` | `policy-audit.test.ts`, `harness.test.ts` |
| MCP capability filtering | `packages/bridge-mcp/src/index.ts` | `tests/integration/mcp-stdio.test.ts` |
| Loopback-only API, adapter allowlist for intake | `apps/server/src/{main,app}.ts` | `app.test.ts` |
| REST cannot self-approve: gated operations refused, `approved` body field rejected | `apps/server/src/app.ts` | `app.test.ts` |
| jq filter guard (module/file builtins rejected; defence in depth behind the sandbox) | `packages/engine/src/jq-filter.ts` | `jq-filter.test.ts` |
| Loopback-only dashboard (`-H 127.0.0.1`) | `apps/forge/package.json` | `tests/forge-bind.test.ts`, checked with `ss -ltn` |
| Absolute default audit/artifact paths | `packages/engine/src/util.ts#stateHome`, `capforge-mcp.ts` | `state-home.test.ts`, `mcp-stdio.test.ts` |
| Dependency audit, SBOM, SHA-pinned Actions | `.github/workflows/ci.yml` | CI |

## Findings log

| Date | Finding | Severity | Status |
| --- | --- | --- | --- |
| 2026-11-26 | Audit records initially stored raw argv (could contain `--arg` secrets) | Medium | Fixed: redacted placeholders with digests |
| 2026-11-26 | No network/filesystem-read isolation for targets | High (for untrusted targets) | Mitigated 2026-12-03 on Linux by the bubblewrap sandbox (ADR-0013, escape corpus). Open: macOS/Windows/32-bit ARM (no sandbox, calls refused unless opted out), `network` class has unfiltered host network, shared kernel |
| 2026-11-26 | Control API unauthenticated | High (if exposed) | Open — loopback enforced; auth in M3 |
| 2026-11-26 | Calls rejected by MCP SDK input validation are not audited | Low | Open |
| 2026-11-26 | Next.js pulls LGPL-3.0 `sharp-libvips` (optional) | Licensing | Open — before any distribution |
| 2026-12-03 | `jq.eval` (class `read`) could read host `.json`/`.jq` files via jq's module system (`import ... {search:"/dir"}`) | High | Mitigated: harness `jqFilter` guard rejects module/file builtins; since 2026-12-03 the sandbox also blocks it with the guard removed (escape corpus) |
| 2026-12-03 | REST honoured a caller-set `approved` flag (self-approval when write/destructive classes enabled) | High (opt-in config) | Fixed: flag removed; gated operations refused over REST |
| 2026-12-03 | Dashboard (`next start`) listened on all interfaces while the API is loopback-only | Medium | Fixed: scripts bind 127.0.0.1 |
| 2026-12-03 | Two servers sharing one audit file fork the hash chain; default audit path depended on the cwd | High | Fixed: default path is absolute and stable (PR #5); appends are file-locked with a tail re-read, proven with a multi-process test (PR "Reliable core") |
| 2026-12-03 | SQL read classifier treated `PRAGMA query_only(0)`-style setter calls as reads; `edit()` and `fts3_tokenizer()` were not on the blocked-function list | Low (databases are opened `-readonly` and only one statement runs) | Fixed: setter forms rejected, functions blocked, cases added to the permanent corpus |
| 2026-12-03 | SQL read classifier rejected legitimate reads (DISTINCT … ORDER BY, window functions, recursive CTEs) because it treated every write opcode as a violation | Usability (fail-closed side) | Fixed: writes to the plan's own ephemeral cursors are allowed, anything else still rejected; analysis unit-tested on synthetic plans |
| 2026-12-03 | Packages are trusted code: re-checksummed edits to a package's map load and bypass permissions/approval | Medium | Open — documented; signing in M3 |
| 2026-12-03 | Sandbox: RLIMIT_NPROC applied outside the user namespace counts every process of the host user, so a busy host made bwrap fail to start | Low (fail-closed: nothing ran) | Fixed during development: the process cap is applied by `prlimit` inside the sandbox |
| 2026-12-03 | Sandbox residual risks: shared host kernel (seccomp denylist, not allowlist), same host uid, no cgroup memory/IO limits, TOCTOU between executable hash check and bind, `dlopen`ed libraries not bound | Medium | Open — documented in THREAT_MODEL / ADR-0013 |
| 2026-12-02 | `cross-spawn@7.0.6` (via MCP client 2.4.0) GHSA-ghv9-86vm-4v8m critical, Windows batch injection | High (Windows only) | Fixed: `pnpm.overrides` pins `cross-spawn@7.1.2` |


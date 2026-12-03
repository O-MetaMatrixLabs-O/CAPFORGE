# Security

- Threat model: [../../THREAT_MODEL.md](../../THREAT_MODEL.md)
- Reporting: [../../SECURITY.md](../../SECURITY.md)
- Sandbox decision: [ADR-0007](../adr/0007-sandbox-strategy.md); package integrity: [ADR-0008](../adr/0008-package-integrity-and-signing.md); audit: [ADR-0010](../adr/0010-audit-log.md)

## Controls index (v0.1)

| Control | Code | Test |
| --- | --- | --- |
| No-shell process execution, minimal env, scratch cwd, timeout, output cap, prlimit | `packages/engine/src/sandbox.ts` | `sandbox.test.ts` |
| Deny-by-default grants, permission classes, approval gates | `packages/engine/src/policy.ts` | `policy-audit.test.ts` |
| Input/output JSON Schema validation, input size cap | `packages/engine/src/harness.ts` | `harness.test.ts` |
| Executable sha256 pin | `harness.ts#verifyExecutable` | `harness.test.ts` |
| Artifact sink path safety, no overwrite | `harness.ts#writeArtifact` | `harness.test.ts`, jq validation cases |
| Package integrity (checksums, unlisted files, symlinks) | `packages/engine/src/compiler.ts#loadPackage` | `compiler.test.ts` |
| Hash-chained audit, redacted argv | `packages/engine/src/audit.ts` | `policy-audit.test.ts`, `harness.test.ts` |
| MCP capability filtering | `packages/bridge-mcp/src/index.ts` | `tests/integration/mcp-stdio.test.ts` |
| Loopback-only API, adapter allowlist for intake | `apps/server/src/{main,app}.ts` | `app.test.ts` |
| Dependency audit, SBOM, SHA-pinned Actions | `.github/workflows/ci.yml` | CI |

## Findings log

| Date | Finding | Severity | Status |
| --- | --- | --- | --- |
| 2026-11-26 | Audit records initially stored raw argv (could contain `--arg` secrets) | Medium | Fixed: redacted placeholders with digests |
| 2026-11-26 | No network/filesystem-read isolation for targets | High (for untrusted targets) | Open — M3; mitigated by adapter allowlist |
| 2026-11-26 | Control API unauthenticated | High (if exposed) | Open — loopback enforced; auth in M3 |
| 2026-11-26 | Calls rejected by MCP SDK input validation are not audited | Low | Open |
| 2026-11-26 | Next.js pulls LGPL-3.0 `sharp-libvips` (optional) | Licensing | Open — before any distribution |
| 2026-12-02 | `cross-spawn@7.0.6` (via MCP client 2.4.0) GHSA-ghv9-86vm-4v8m critical, Windows batch injection | High (Windows only) | Fixed: `pnpm.overrides` pins `cross-spawn@7.1.2` |


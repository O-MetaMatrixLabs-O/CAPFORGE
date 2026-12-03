# Testing

`pnpm test` runs Vitest across the workspace. **No test mocks the target application**: harness, validation, registry,
API and MCP tests forge a real jq package once per file (`tests/helpers/jq.ts`) and execute `/usr/bin/jq`.

| Layer | Files | What it proves |
| --- | --- | --- |
| Contract | `packages/capability-spec/src/spec.test.ts` | Spec invariants (permission classes, id format, unsigned manifests, JSON Schema export) |
| Unit + security regression | `packages/engine/src/sandbox.test.ts` | No shell interpretation, absolute executables, minimal env, scratch cwd removal, timeout kill, output cap, prlimit memory cap |
| Unit + integration | `intake-inspect.test.ts` | PATH resolution and rejection rules, help parsing with evidence, synthesis gating on observed options |
| Unit | `policy-audit.test.ts` | Deny-by-default, permission classes, approvals, pre-approval scope; audit chain + tamper detection across instances |
| Integration (real jq) | `harness.test.ts` | Typed I/O, injection resistance, schema rejection, `--arg` name validation, timeout, approval gate + no-overwrite, capability filtering, executable pin mismatch, audit redaction |
| Integration (real jq) | `compiler.test.ts` | All operations verified; package tamper detection (modified/added files); compile refusal |
| Integration | `packages/registry/src/registry.test.ts` | Install/conflict/search/get/confirmed removal |
| API | `apps/server/src/app.test.ts` | Full REST flow, adapter allowlist, 403 on write class, REST cannot self-approve (`approved` rejected, gated ops refused), jq import rejected, audit chain |
| **Acceptance (milestone 1)** | `tests/integration/mcp-stdio.test.ts` | External MCP client in a separate process over stdio: discovery, schemas, annotations, invocation, errors, invisibility of ungranted tools, operator-approved write, resources, audit |
| Security regression | `packages/engine/src/jq-filter.test.ts` | jq module/file builtins are blocked (including a real host-file read repro), strings that merely mention the words are not, and the guard is present on both filter operations |
| Unit + integration | `packages/engine/src/state-home.test.ts`, `tests/integration/mcp-stdio.test.ts` | Default state directory is absolute and independent of the working directory |
| Config | `tests/forge-bind.test.ts` | Dashboard scripts bind `127.0.0.1` |
| Docs | `tests/docs-sync.test.ts` | Generated status matrix and JSON Schemas are current |

Also in CI: `pnpm demo` (end-to-end script), `pnpm forge:build`, `pnpm audit --audit-level high`, SBOM generation.

**Not yet covered (Planned):** dashboard E2E (Playwright), MCP conformance against multiple protocol versions, fuzzing of
argv/schema boundaries, mutation testing, performance baselines, Windows/macOS runners.

## Last local run (2026-12-03, Node 24.22.1, jq 1.7, sqlite3 3.46.1)

`pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck` and `pnpm test` (17 files, 88 tests) all passed; CI results are on the pull request. Coverage was measured once in a scratch copy (about 81% of lines) but is not tracked in the repository or CI yet.

## sqlite3 adapter

Tests in `packages/engine/src/sql-classify.test.ts`, `workspace-path.test.ts`, `sqlite3-adapter.test.ts` and
`tests/integration/mcp-sqlite3.test.ts` require a real `sqlite3` binary on PATH (CI installs it when missing).
Destructive MCP tests copy `demo.db` into a throwaway workspace and do not mutate the forged seed used by read tests.


# Testing

`pnpm test` runs Vitest across the workspace (`pnpm test:coverage` adds a v8 coverage report in `coverage/`, git-ignored). **No test mocks the target application**: harness, validation, registry,
API and MCP tests forge a real jq package once per file (`tests/helpers/jq.ts`) and execute `/usr/bin/jq`. Since ADR-0013 those runs go through the bubblewrap sandbox, so the suite needs `bwrap` (or `CAPFORGE_SANDBOX=off`, see DEVELOPMENT.md). In CI the escape corpus refuses to skip.

| Layer | Files | What it proves |
| --- | --- | --- |
| Contract | `packages/capability-spec/src/spec.test.ts` | Spec invariants (permission classes, id format, unsigned manifests, JSON Schema export) |
| Unit + security regression | `packages/engine/src/sandbox.test.ts` | No shell interpretation, absolute executables, minimal env, scratch cwd removal, timeout kill, output cap, prlimit memory cap (process provider) |
| Security: sandbox escape corpus | `tests/sandbox/escape.test.ts` | Hostile bash/python/jq targets cannot read `/etc/passwd`, a planted home-dir secret, `~/.ssh`, `/home`; cannot write outside the workspace or into a read-only workspace; cannot follow a workspace symlink out; no loopback or external network; cannot run `/bin/sh`, `id`, `python3`; no env leakage; no `/proc` view of host processes; fork bomb capped with no leftovers; timeout; output cap; `ptrace` refused by seccomp; jq `import` leak blocked with the filter guard removed. Each case (except the fork bomb, never run unsandboxed) is also run with the sandbox off and must succeed there, proving the test can fail |
| Security: sandbox policy | `tests/sandbox/policy.test.ts` | Fail closed (`SANDBOX_UNAVAILABLE` with a missing bwrap, `SANDBOX_FAILED` when it does not start, no fallback for a wrong `CAPFORGE_BWRAP`), opt-out audited, ro/rw workspace per permission class, no network by default, bwrap argv, seccomp syscall numbers vs kernel headers, ELF reader |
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
| Concurrency | `packages/engine/src/audit-concurrency.test.ts` (+ `tests/helpers/audit-writer.ts`) | Five real processes append to one audit log concurrently and the chain stays valid with no lost or duplicated records; stale-lock recovery; corrupt-tail fail-closed; very large records |
| Concurrency + API | `apps/server/src/reliability.test.ts`, `packages/registry/src/registry.test.ts` | Parallel `/package` all succeed with distinct versions; new package version used without restart; highest semver is latest; atomic locked installs; sqlite3 works over REST |
| API | `apps/server/src/errors.test.ts` | 400/415/413/404 with stable codes for bad JSON, content type, oversize, unknown route |
| Integration | `tests/integration/mcp-availability.test.ts` | In-process MCP client: no approval-gated or workspace-less tool is listed unless it can succeed |
| Security regression | `packages/engine/src/sql-corpus.test.ts`, `tests/integration/sql-corpus-e2e.test.ts`, `tests/helpers/sql-corpus.ts` | 97-statement mutation/evasion/false-positive corpus through the classifier and through real sqlite3 (database file byte-identical afterwards); rejection messages; plan analysis on synthetic plans |
| Docs | `tests/docs-sync.test.ts` | Generated status matrix and JSON Schemas are current |

Also in CI: `pnpm demo` (end-to-end script), `pnpm forge:build`, `pnpm audit --audit-level high`, SBOM generation.

**Not yet covered (Planned):** dashboard E2E (Playwright), MCP conformance against multiple protocol versions, fuzzing of
argv/schema boundaries, mutation testing, performance baselines, Windows/macOS runners.

## Last local run (2026-12-03, Node 24.22.1, jq 1.7, sqlite3 3.46.1)

`pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck` and `pnpm test:coverage` all passed: 23 files, 326 tests. 211 of those are parametrized cases of the 97-statement SQL corpus (run twice: classifier and end to end), so the number overstates breadth; 115 are individual behaviour tests. `pnpm demo` also passed. CI results are on the pull request.

**Coverage** (v8, `pnpm test:coverage`, measured not enforced; no threshold yet): statements 87.4% (about 1322/1513), branches 78.1% (847/1084), functions 91.5% (195/213), lines 91.3% (about 1212/1327); the covered-line counts move by a line or two between runs because some concurrency paths are timing dependent. Included: `packages/*`, `adapters/*`, `apps/server`. Not measured: code that only runs in subprocesses (the `capforge-mcp` bin and tests that spawn it) and the Forge UI. CI prints the same summary to the job summary on Node 24 (`scripts/coverage-summary.ts`).

## sqlite3 adapter

Tests in `packages/engine/src/sql-classify.test.ts`, `workspace-path.test.ts`, `sqlite3-adapter.test.ts` and
`tests/integration/mcp-sqlite3.test.ts` require a real `sqlite3` binary on PATH (CI installs it when missing).
Destructive MCP tests copy `demo.db` into a throwaway workspace and do not mutate the forged seed used by read tests.


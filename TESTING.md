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
| CLI unit + command | `apps/cli/src/cli.test.ts`, `apps/cli/src/commands.test.ts` | Argument parsing and `--help` for every command, error format, exit codes, no stack without `--debug`, doctor on Linux/Windows/macOS inputs (simulated platforms), mcp-config JSON for all clients incl. Windows paths with spaces, list/inspect output |
| CLI end to end (real jq, sqlite3) | `tests/integration/cli-e2e.test.ts` | `forge` validates against the real binaries and is idempotent, `mcp-config` output launches a working server for a real MCP client, a moved registry still works, `demo` passes 10/10 twice |
| Windows semantics (simulated on any OS) | `packages/engine/src/windows-compat.test.ts` | `.exe` lookup, reserved device names, trailing dots, SystemRoot-based environment; the real Windows run is the CI job |
| Docs | `tests/docs-sync.test.ts` | Generated status matrix and JSON Schemas are current |
| API (dashboard) | `apps/server/src/dashboard-api.test.ts` | The merged REST+MCP audit view (empty, merged newest first, limit, tampered chain located by file, unreadable file reported not hidden), `/api/environment`, package detail with `?version=` and integrity, 404s, a corrupt log through `/api/audit` |
| Unit (dashboard data mapping) | `apps/forge/lib/lib.test.ts` | Permission tones and the unknown-class fallback, UTC time and duration formatting, POSIX and Windows base names, package summaries (zero validation cases is not a pass), version sorting, search, operation case states, schema rows, outcome / isolation mapping, query-string filters ignore unknown values, the chain verdict (broken and unreadable are always bad, empty is not "verified"), status counts, nav |
| Unit (design tokens) | `apps/forge/app/design-tokens.test.ts` | WCAG AA contrast (4.5:1) of the text, muted, accent and tone colours on every surface, read from the real CSS |
| Component (dashboard) | `apps/forge/app/components.test.tsx` | Badges carry a glyph and a text label, empty states show the exact command, error states are alerts that name the API address, a broken chain is announced as an alert, the audit table shows outcome / isolation / reasons and escapes hostile record text |
| End to end (Playwright, Chromium) | `e2e/*.spec.ts`, `playwright.config.ts`, `e2e/seed.ts` | Real servers (the API from `apps/server` and the production build of `apps/forge`) over four state directories: seeded (a forged jq package and real allowed / refused calls), empty, tampered audit log, and API down. Checks every page's key content, read-only (no non-GET form, only Search / Apply buttons), navigation, search and filters, the package detail (operations, approvals, pin, integrity), the CSP with a fresh nonce per request and the other headers, the favicon, the skip link and focus outline, no console or CSP errors, and no horizontal scroll at 1280, 1024 and 800 px |

Also in CI: `pnpm demo` (end-to-end script), `pnpm forge:build`, `pnpm audit --audit-level high`, SBOM generation.

**Dashboard end to end:** `pnpm forge:build && pnpm test:e2e` (first run: `npx playwright install chromium`). The suite starts its own servers on 127.0.0.1 ports 4511-4513, 3511-3514 and 4599 (nothing listens on it, on purpose) and keeps state under the OS temp directory (`CAPFORGE_E2E_DIR` to move it). It runs on Linux in CI (job `forge`) with `CAPFORGE_SANDBOX=off`, so the seeded calls show "not isolated" there; locally with bubblewrap they show "isolated · bwrap". It tests rendering and safety headers, not the sandbox. Screenshots: `CAPFORGE_SCREENSHOTS=<dir> npx playwright test --project=screenshots`. **Not run in a browser on Windows or macOS** (the Windows job runs lint, typecheck and the unit and component tests only); no screen reader, zoom or colour-blindness testing has been done beyond the contrast test and the glyph-plus-text rule.

**Not yet covered (Planned):** browser tests on Windows and macOS, MCP conformance against multiple protocol versions, fuzzing of
argv/schema boundaries, mutation testing, performance baselines, a macOS runner, Node 22 on Windows, any Windows isolation test (there is no Windows sandbox).

## Dashboard branch run (2026-12-03, `feat/forge-dashboard`, Node 24.22.1, Linux x64, bubblewrap on)

`pnpm lint`, `pnpm typecheck`, `pnpm test:coverage` (33 files, 475 tests, 0 skipped; 46 of them are dashboard unit and component tests) and `pnpm forge:build` passed, and the 22 Playwright tests passed in Chromium (Chrome Headless Shell 159) both with the sandbox on and with `CAPFORGE_SANDBOX=off` (what CI uses). Coverage (measured, not enforced): statements 86.8%, branches 76.4%, functions 88.6%, lines 89.9%. Not run: Windows or macOS browsers.

## Last local run (2026-12-03, Node 24.22.1, jq 1.7, sqlite3 3.46.1 and again with sqlite3 3.54.1)

`pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck` and `pnpm test:coverage` all passed: 29 files, 421 tests (0 skipped on Linux). Large parts of the count are parametrized: 211 cases of the 97-statement SQL corpus (run twice: classifier and end to end), so the number overstates breadth. `pnpm demo` also passed (10/10 checks). CI results are on the pull request.

**Windows (GitHub `windows-latest`, CI job "Windows (no sandbox ...)")**: Node 24, jq 1.8.2 and sqlite3 3.54.1 from Chocolatey, sandbox explicitly off. 28 of 29 files and 389 of 421 tests ran and passed; 32 are skipped by design: the Linux-only bubblewrap escape corpus (20), the sandbox policy tests that need bwrap (8), the POSIX-only sandbox runner cases (2: the POSIX environment key set and prlimit), and 2 CLI tests that require the Linux sandbox. Those skips say nothing about isolation on Windows: **there is none**, and it is not tested. The job then runs `capforge --help`, `doctor`, `demo --no-sandbox` and `forge jq` + `mcp-config` (parsed with PowerShell). Not run anywhere: Node 22 on Windows, macOS, a real user's Windows machine.

**Coverage** (v8, `pnpm test:coverage`, measured not enforced; no threshold yet): statements 86.6% (2082/2405), branches 75.9% (1287/1696), functions 87.2% (328/376), lines 89.9% (1896/2108); the covered-line counts move by a line or two between runs because some concurrency paths are timing dependent. Included: `packages/*`, `adapters/*`, `apps/server`, `apps/cli`. The figures are lower than the previous run because new code was added and `packages/bridge-mcp/src/serve.ts` is exercised only through subprocess tests. Not measured: code that only runs in subprocesses (the `capforge-mcp` bin and tests that spawn it) and the Forge UI. CI prints the same summary to the job summary on Node 24 (`scripts/coverage-summary.ts`).

## sqlite3 adapter

Tests in `packages/engine/src/sql-classify.test.ts`, `workspace-path.test.ts`, `sqlite3-adapter.test.ts` and
`tests/integration/mcp-sqlite3.test.ts` require a real `sqlite3` binary on PATH (CI installs it when missing).
Destructive MCP tests copy `demo.db` into a throwaway workspace and do not mutate the forged seed used by read tests.


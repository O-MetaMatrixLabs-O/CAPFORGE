# Engineering journal

Newest first. Each entry: what was done, why, alternatives rejected, what failed and how it was resolved, what is incomplete, next.


## 2026-12-27 — Windows sandbox: concurrency safety and crash-leftover cleanup

**Implemented** (branch `feat/windows-sandbox-cleanup-concurrency`, PR #19): ACL read-modify-write operations in the helper are serialized with a named mutex, including takeover of an abandoned mutex. Each call writes a durable lease before creating its profile or granting access; the helper adds its own identity before creating the profile. Dead leases are swept before later sandboxed calls and by `doctor`. The helper cache is published with a hard link so concurrent builds do not replace each other.

**What failed and how it was resolved** (GitHub Windows runner): the first Windows CI run failed only in the crash-leftover test, because the test-support `--grant-only` mode was still required to pass the run-mode arguments. The parser now accepts it without them. The concurrency test passed on that first run.

**Result**: all 6 CI checks passed. Windows: 513 tests passed, 35 skipped, including 23/23 Windows sandbox cases. Sandboxed demo: jq 16/16, sqlite3 17/17, 10/10 checks.

**Incomplete / next**: standard-user and Windows 10/11 desktop runs; a Node process that dies while its helper keeps running leaves the lease until the helper exits; leases are only swept for the same state directory; LPAC; runtime-loaded DLLs.


## 2026-12-27 — Windows sandbox: Chocolatey-installed jq and sqlite3

**Implemented** (branch `feat/windows-sandbox-chocolatey`, PR #18): Chocolatey ShimGen shims are resolved to the real executable by reading the target path from the shim's .NET user-string heap, without running the shim. Intake pins the real executable. The AppContainer provider resolves shims again for packages pinned to a shim earlier. DLLs imported from next to the executable are granted for the call. Unsafe shims are refused.

**What failed and how it was resolved** (GitHub Windows runner)
- The first parser assumed the literal order produced by Mono `mcs`. The real shims on the runner use a different order, so they were not recognised. Temporary diagnostics printed their user strings, and the parser now locates the literal sequence by content. Two unit tests also compared paths that differ only by the Windows short-name form of the temp directory; they now compare real paths.
- Once jq ran, its "environment is minimal" validation failed because the target saw `LOCALAPPDATA`. Giving the target an environment without `LOCALAPPDATA` made `CreateProcess` fail with error 203, so that change was reverted and the validation case now allows `LOCALAPPDATA`.

**Result**: Windows CI passed, including the sandboxed demo (jq 16/16, sqlite3 17/17, 10/10 checks), which is now a gating step.

**Incomplete / next**: standard-user and Windows 10/11 desktop runs; older packages pinned to a shim pin only the shim; runtime-loaded DLLs; LPAC; profile/ACE sweeper.

## 2026-12-16 — Windows sandbox, first slice: AppContainer + Job Object

**Implemented** (branch `feat/windows-sandbox-appcontainer`, PR #14): the `appcontainer` execution provider and its C# helper, compiled on first use with the csc.exe that ships in .NET Framework 4.x; doctor/preflight self-test; the Windows corpus in `tests/sandbox/windows-escape.test.ts`; ADR-0015.

**What failed and how it was resolved** (all on the GitHub Windows runner; nothing reproduces on Linux)
- The first run failed closed at the ACL grant for `C:\Windows\System32\cmd.exe` (owned by TrustedInstaller; access denied). The fix skips the grant when ALL APPLICATION PACKAGES can already read and execute the file.
- `CreateProcess` then failed with Win32 error 203 (`ERROR_ENVVAR_NOT_FOUND`). It needs `LOCALAPPDATA` to set up an AppContainer, and the helper's environment is minimal. Now `LOCALAPPDATA` is passed.
- Two corpus cases used `node.exe` to spawn children inside the sandbox. `spawn` hung with pipes and failed with `EPERM` when detached. A temporary diagnostic test showed that native nested processes (`cmd.exe` inside `cmd.exe`) work. Removing the job's UI restrictions changed nothing, so they were restored. The root cause is not established. The cases now use `cmd.exe` chains, and the limitation is recorded in ADR-0015.
- The informational sandboxed demo fails as predicted: Chocolatey's `jq.exe` / `sqlite3.exe` shims cannot start the real tools, which are not granted. `doctor` now says so instead of printing the shim's error as a version.

**Incomplete / next**: resolve Chocolatey shims (and grant/pin the real executable); PE dependency resolution; LPAC to drop the ALL APPLICATION PACKAGES read access; a sweeper for orphaned per-run profiles/ACEs; a test on a real Windows 11 desktop as a standard user.

## 2026-12-03 — Clean, easy-to-use dashboard (read-only), with browser tests

**Implemented** (branch `feat/forge-dashboard`, based on `main` after PR #8; the owner asked for "a clean and easy to use dashboard")
- `apps/forge` rebuilt around four real pages: Overview, Packages (+ detail), Activity, Status. Everything is a server component that reads the local API; there is no client JavaScript except the navigation highlight and the error boundary, and the search and filter forms are plain GET forms, so the pages work and can be bookmarked.
- One stylesheet with colour, spacing and type tokens; AA contrast is a unit test that reads the CSS. Tone is always glyph plus text. Keyboard focus ring, skip link, scrollable tables are focusable, sidebar becomes a top bar under 980 px.
- Honest by construction: a down API, a missing package, an empty registry or log, a corrupt log and a broken hash chain each have their own message; zero validation cases is not shown as a pass; an empty log does not get a green "verified" banner. The eight modules without a backend are collapsed under "Planned" and are not links. No button runs or approves anything.
- Server additions the pages needed: `/api/environment`, package detail with integrity and versions, and `/api/audit` merging the REST and MCP logs with a verdict per file. The audit endpoint used to swallow read errors (`.catch(() => [])`), which would have shown a corrupt log as empty; that was a real defect found while designing the chain banner.
- CSP with a per-request nonce and `strict-dynamic` from `proxy.ts`, other headers from `next.config.ts`, favicon.

**Decision** — the API server now uses the CLI's state directory (`~/.capforge/cli`) by default. Before, `capforge forge jq` and the dashboard looked at different directories, so the "empty" page would have told users to run a command that did not change what they saw. Cost: packages in the old `~/.capforge/server` need re-forging.

**Rejected** — a component library or Tailwind (no new runtime dependency for four pages); client-side data fetching (would put the API address in the browser and need CORS); showing the demo's isolated audit log in the dashboard (it is deliberately separate; the Activity empty state says so); an "approve" or "run" button (no approval flow exists, and a button that cannot work is worse than none).

**What failed and how it was resolved**
- The first screenshots were of the loading skeleton: streaming pages need the test to wait for the real content. The e2e helper waits for `[aria-busy]` to go away.
- The first overview put "Recent activity" in a half-width card; with five table columns the rows wrapped to a hundred pixels tall. It is full width now.
- With the API down the overview repeated the same error four times; it now shows it once.
- Biome's accessibility rules reject `tabIndex` on a scrollable div; keyboard access to scrollable tables is the point, so there is one `ScrollRegion` component with one documented suppression.
- An empty-state hint said the demo creates activity; it does not (it keeps its own log). Fixed before it shipped; the e2e tests now pin the corrected text.

**Incomplete** — running or approving from the UI (needs the approval flow); auth for the API and dashboard (loopback only); real-time updates (reload to refresh); the planned modules; browser tests on Windows and macOS (Chromium on Linux only); no screen-reader or zoom testing.

**Follow-up (same day, same PR)** — the first dashboard screenshots showed stale copy from the adapter packages: Known limitations still described "Sandbox v0.1" as process-level with "real filesystem isolation (ADR-0007) is Planned", and a refused jq `import` said "because the sandbox does not yet isolate filesystem reads". Both were written before PR #7. The jq and sqlite3 limitation strings and the `FILTER_DENIED` message now describe bubblewrap and keep the guards as defense in depth (and as the only protection when the sandbox is off / on Windows). Already-installed packages keep the old text until they are re-forged.

**Next** — approval flow (so the dashboard can show pending approvals), then the Security Center page on top of the audit data that already exists.

## 2026-12-03 — One-command experience: `capforge` CLI, two-target demo, first real Windows run

**Implemented** (branch `feat/capforge-cli`, PR #8; Windows prioritised over macOS per the owner)
- `apps/cli`: `doctor`, `forge`, `serve`, `mcp-config`, `list`, `inspect`, `demo` on Node's `util.parseArgs` (no new dependency); coded errors with documented exit codes, `--debug` for stack traces, a preflight that refuses early with the fix (Node version, sandbox). `capforge-mcp` and `capforge serve` share one server runner.
- `capforge demo` (also `pnpm demo`) runs jq and sqlite3 end to end and checks 10 things, including that DROP TABLE through the read tool is refused and the audit chain verifies. It owns `<home>/demo` and recreates it each run, so repeated runs print the same result.
- Windows: path/executable/env handling, reserved names, CRLF, `.gitattributes`; a `windows-latest` CI job with the sandbox explicitly off. ADR-0014 records Windows isolation research (AppContainer, Job Objects, Windows Sandbox, WSL2). Nothing was built or prototyped.

**What failed and how it was resolved** (the Windows run found real bugs; none were visible on Linux)
- First Windows run: 62 failed tests. One cause explained most: `loadPackage` compared `relative()` paths (backslashes) with the forward-slash keys in `checksums.json`, so no package could load. Fixed by normalising keys to `/`. The rest: CRLF help output defeated the option regexes; tests used POSIX binaries and POSIX path expectations.
- A timeout hung 30 s on Windows: Chocolatey's `jq.exe` is a shim that launches the real program, `kill()` ended only the shim and the orphan held the pipes. Now `taskkill /T /F`. A temporary diagnostic workflow (removed) confirmed the real `sqlite3.exe` and its shim behave the same.
- **`sqlite3.query` silently returned `[]`** on the runner (sqlite3 3.54.1; Linux CI had 3.46.1). With `-bail`, 3.54 runs a SQL `-cmd` and then skips the statement argument, exit 0. Reproduced on Linux with the official 3.54.1 binary. The validation cases caught it, which is what they are for. The `-cmd "PRAGMA query_only=ON"` was removed; `-readonly` is the enforcement. The suite now passes against 3.46.1 and 3.54.1.
- The jq "environment is minimal" case failed on Windows: the OS adds `HOMEDRIVE`, `HOMEPATH`, `LOGONSERVER`, `SYSTEMDRIVE`, `USERDOMAIN`, `USERNAME`, `WINDIR` to any child with a minimal environment (a plain Node child showed the same). They are allowed explicitly in the case; they are names, not secrets, but `USERNAME`/`LOGONSERVER` do tell the target who is logged in.
- Pushing a branch does not start CI here (workflows run on `pull_request` and `main`), and my first push had a broken workflow file (`name:` values containing `: `) that Biome caught only afterwards; I opened a draft PR to get Windows feedback and fixed the file.

**Alternatives rejected**: a CLI framework (commander/yargs: new dependency for little gain); shelling out for the demo (kept in-process MCP client over a real stdio subprocess instead); faking a Windows sandbox with a Job Object alone (limits only, no isolation: would overclaim).

**Verified vs not**
- Verified on a real Windows runner (GitHub `windows-latest`, Node 24, jq 1.8.2 and sqlite3 3.54.1 from Chocolatey): lint, typecheck, 389 tests (32 skipped by design: the Linux-only sandbox suites), `capforge --help`, `doctor`, `demo --no-sandbox` (10/10), `forge jq --no-sandbox`, `mcp-config`.
- Not verified: Node 22 on Windows, a real user's Windows machine, PowerShell/cmd quirks beyond CI, Claude Desktop or Cursor launching the generated config, macOS, ARM.

**Incomplete / next**: Windows sandbox (research only); `rebind` for moving a package to another machine; generic discovery (only jq and sqlite3 are supported); npm distribution; a pinned `.exe` that is a Chocolatey shim hashes the shim, not the real tool (documented in ADR-0014); coverage of `serve.ts` only happens in subprocess tests, so the measured number dropped (89.9% lines vs 91.3%).

## 2026-12-03 — Sandbox milestone: bubblewrap for every target process

**Implemented** (branch `feat/sandbox-bwrap`, ADR-0013)
- `packages/engine/src/sandbox/`: `bwrap.ts` (plan + run, `--json-status-fd` to know whether the child really started), `elf.ts` (static ELF64 parser: interpreter + transitive `DT_NEEDED` resolved through `/etc/ld.so.conf` and default dirs), `seccomp.ts` (classic BPF generated in-process; x86_64 and aarch64 tables), `provider.ts` (bwrap and unsandboxed providers, `CAPFORGE_SANDBOX`, status for health/startup lines). Harness derives mounts/network per permission class and records the sandbox report in every audit record, including refusals.
- Escape corpus with teeth: every case except the fork bomb is also run unsandboxed and must succeed there. The jq `import` repro from the audit is re-run with the `jqFilter` guard stripped from the map: it leaks the planted secret without the sandbox and fails with it.

**What failed and how it was resolved**
- Setting RLIMIT_NPROC before bwrap made namespace creation fail ("Creating new namespace failed"): the limit counted all 141 processes of the box user. Moved `prlimit` inside the sandbox (per-user-namespace counting), cap 32; a bounded test shows spawning stops there and a fork bomb leaves no processes.
- The jq "environment is minimal" validation case broke: `LD_LIBRARY_PATH` (dropped; the glibc loader finds the bound libs in its default multiarch dirs without `ld.so.cache`) and `PWD` (bwrap always sets it; case now ignores it).
- bash inside the sandbox warned about the locale; the C.UTF-8 locale directory is bound read-only.
- First escape-test draft globbed `HOME:/home/*` as one word, which never matches anything, so the teeth check failed honestly; split into separate words.

**Alternatives rejected for now** (see ADR-0013): nsjail (not packaged on Debian stable, needs cgroup delegation for its extra value), gVisor (best kernel-surface story but heavier, not tried rootless), rootless Podman (per-call startup + image management), Landlock-only (no pid/ipc isolation, needs a native helper). All remain pluggable behind `ExecutionProvider`.

**Not done / residual**
- Shared host kernel; seccomp is a denylist. Same host uid outside the namespace. No cgroup memory/IO accounting. `network` class gets the host network unfiltered. TOCTOU between hash check and bind. `dlopen`ed libraries are not bound (fails, does not escape). `prlimit` is visible inside the sandbox.
- aarch64 never run on hardware; 32-bit ARM, macOS and Windows have no sandbox (refused unless opted out).
- CI relaxes `kernel.apparmor_restrict_unprivileged_userns` on the runner; hosts need the same or an AppArmor profile for bwrap.

## 2026-12-03 — P1 "Reliable core" fixes from the hands-on audit

**Implemented** (branch `fix/p1-reliable-core`, stacked on the P0 branch; tests written first for the race, stale cache and sqlite REST bugs and watched failing before the fixes)
- Audit log: `withFileLock` (lockfile created with `O_EXCL`, owner pid inside, stale-owner takeover) around every append, last record re-read from the end of the file under the lock. Proven with five real processes appending 20 records each (100 records, valid chain, unique seq). Failed before the fix. Corrupt last line now throws `AUDIT_CORRUPT` instead of resetting the chain to genesis (the old `init()` swallowed read errors).
- Package builds: version allocation + compile + install under a registry build lock; unique build dirs (uuid) removed after install; registry index written via temp file + rename, installs staged then renamed, all index updates locked; `latest` = highest semver. Harness cache keyed by version. Reproductions before the fix: 3 parallel builds gave 201/500/500; a version installed behind the server's back was ignored; `0.9.0` beat `0.10.0`.
- sqlite3 over REST: each sqlite3 package's workspace (`workspaces/<package>`) is seeded once with `demo.db` using the target's pinned sqlite3; the validation scratch copy (which holds rows validation inserted) is separate. Response includes `workspace`.
- MCP: `Harness.unavailable()` / `usableOperations()`; tools needing approval without `--approve`, or a workspace without `--workspace`, are not listed; reasons go to server instructions and stderr.
- SQL: plan analysis tracks ephemeral cursors (see ADR-0012 update). The three false positives from the audit now pass; every refusal explains itself; `SQL_ERROR` vs `SQL_REJECTED`; `EXPLAIN` through `sqlite3.query` now returns JSON (`-cmd ".explain off"`; the old result was a parse failure). Building the corpus found that `PRAGMA query_only(0)` was classified read (harmless in practice: `-readonly`, one statement) and that `edit()`/`fts3_tokenizer()` were not blocked; fixed.
- REST errors: Fastify client errors mapped to 400/413/415/404 with stable codes; `text/plain` parser removed so a wrong content type is a clean 415; unknown routes use the standard error shape.
- Coverage: `@vitest/coverage-v8` 5.1.2 (dev), `pnpm test:coverage`, CI summary. `pnpm audit` clean.

**Decisions** — lock file with pid + age rather than a new dependency (`proper-lockfile`); advisory, local only. Hide unusable MCP tools rather than mark them (an agent cannot act on a "this will fail" tool and listing it invites retries). Rejected: relying on a SQL parser library; weakening the read check to "allow all ephemeral-looking opcodes" (the cursor-ownership check is what keeps it provable).

**What failed / resolved** — a first lock-takeover draft used `rm(lock.stale-*)` which does not glob; replaced with an explicit rename-aside-then-delete after re-checking the lock content. The takeover race is narrowed, not eliminated (documented in `file-lock.ts`). The forged package's workspace contains validation leftovers (`cherry` row), so corpus tests seed their own pristine database.

**Not done / deferred**
- Known limits: the file lock is advisory and local-only (no NFS guarantees); the SQL write/destructive WHERE heuristic is unchanged; REST has no approval flow; the target registry (in-memory targets) is still lost on restart; real sandboxing (ADR-0007) is next.
- Out of scope for this PR by agreement: CLI UX (stack traces, `--help`, a `capforge` CLI) and UI pages.
- Coverage is informational only; subprocess-run code (the MCP bin) is not measured.

## 2026-12-03 — P0 "Truth and safety" fixes from the hands-on audit

**Implemented** (branch `fix/p0-truth-and-safety`; audit report in `/workspace/capforge-docs/polish/AUDIT-2026-12-03.md`)
- jq filter guard (`packages/engine/src/jq-filter.ts`, `execution.guards.jqFilter`): scans the filter outside string literals (strings, `\( )` interpolation and comments handled conservatively) and rejects `import`, `include`, `modulemeta`, `get_search_list`, `input_filename`. Tests include the audit repro that read a host JSON file.
- REST can no longer self-approve: `approved` removed from the invoke body (400 `APPROVAL_NOT_SUPPORTED`), approval-gated operations refused (403 `APPROVAL_REQUIRED`).
- Dashboard scripts bind `127.0.0.1`; verified with `ss -ltn` and a request via the non-loopback address.
- Default MCP and API state moved to absolute paths (`$CAPFORGE_HOME` or `~/.capforge/{mcp,server}`).
- Docs: corrected overstated or stale claims (README audit sentence and screenshot caption, THREAT_MODEL T1/T8/T12, REST.md, MCP-BRIDGE, TESTING, ROADMAP, funding A/D, whitepaper and funding references to a GitHub "organization"; the account is a personal user account).

**Not done / deferred**
- Cross-process audit-chain safety (two servers on one audit file still fork the chain), server race conditions, REST+sqlite3 workspace bug, MCP visibility of unusable tools, SQL classifier false positives, CLI error UX and the `capforge` CLI, UI pages: planned for later PRs.
- No branch protection (needs a paid plan or a public repository); PR-only discipline is a convention (GOVERNANCE.md).
- The jq guard is not isolation. Real filesystem/network sandboxing remains Planned (ADR-0007).

## 2026-12-02 — Phase I research design (discovery vs capability generation)

**Implemented (docs only, no product-feature code)**
- Wrote `docs/research/phase1/` on branch `docs/phase1-research-design`, grounded in the jq slice on `main` and the sqlite3 adapter at `e8fe322e0b70ce173657dc4a693dab011b96d7d2` ([PR #2](https://github.com/O-MetaMatrixLabs-O/CAPFORGE/pull/2), merged to `main` 2026-12-02 at 11:37 p.m. America/Chicago). [PR #3](https://github.com/O-MetaMatrixLabs-O/CAPFORGE/pull/3) merged at 11:43 p.m. the same evening. This branch was rebased onto that `main`.
- Verified taxonomy counts against the PR #2 code and tests. Corrections: 40 sqlite3 options are *parsed* help lines, not all 43 dash-leading lines; 103 discovered items are not capabilities; generated operations = 0; 67 tests are the full suite at `e8fe322`, not sqlite-only.
- Defined a falsifiable hypothesis, proposed (not achieved) quantitative objectives, an experiment protocol, benchmarks, additional targets (Gitea OpenAPI; existing MCP server via a broker), related work from sources actually opened, and a 6–12 month roadmap with filesystem and network sandboxing as a critical workstream.
- Revised `docs/funding/sbir/project-pitch-working-draft.md` (and the `/workspace/capforge-docs` working copy) to this direction, still marked **DRAFT — NOT FOR SUBMISSION**, within NSF character limits.

**Rejected** — treating the 103 sqlite3 discoveries as capabilities; inferring engineering hours from git history; claiming generated operations or formal classification accuracy that do not exist; merging this work into `main` without review.

**Not done:** no Pitch submitted, no SAM/Research.gov registration, no corporate restructuring, no sandbox implementation, no generator implementation.

**Next** — after review of this PR, re-pin the baseline SHA if the adapter changes. Sandboxing remains the highest-priority engineering gap (SYS-1).

## 2026-12-02 — Import REA audit, corrected mandate, and NSF SBIR eligibility package

**Implemented (docs only, no code changes)**
- Finished the uncommitted import of research/funding drafts into `feat/phase0-1-foundation`.
- Recopied `docs/funding/sbir/eligibility-assessment.md` and `gaps-and-actions.md` from the 2026-12-02 drafts: core NSF SBIR Phase I eligibility **Met** on Matthew's statements (sole U.S.-citizen owner; PI, 40+ hours a week, MetaMatrix Labs his only job; Louisiana LLC with EIN and D-U-N-S). Remaining items are registrations/documentation for a full proposal, not a Project Pitch. Louisiana resources (LTTO/FAST, LSBDC, APEX, Phase 0) and a UEI-vs-D-U-N-S note included.
- Also committed: corrected mandate (`docs/research/mandate/`), full morluto/rea v6.10.1 audit + evidence, infrastructure credits, LLC-compatible grants, corporate-conversion analysis (no conversion recommended now).
- Kept the whitepaper's 2026-11-26 CI-verification status note (did not overwrite it with the older draft). Updated C-grant open questions to point at the eligibility assessment.

**Not done:** no Pitch submitted, no SAM/Research.gov/SBA registration, no corporate restructuring, PR #1 not merged.

**Follow-up on the same branch:** CI for the docs commit failed only on `pnpm audit --audit-level high`: GHSA-ghv9-86vm-4v8m (critical, Windows command injection) in `cross-spawn@7.0.6`, pulled by `@modelcontextprotocol/client@2.4.0`. Pinned `cross-spawn` to the patched 7.x release **7.1.2** via a `pnpm.overrides` entry. Audit is clean again; 46 tests still pass. The advisory is Windows-specific; CAPFORGE's CI and default runtime are Linux.

Also added `docs/funding/sbir/project-pitch-working-draft.md` (DRAFT — NOT FOR SUBMISSION) as the cleaner text for Matthew to rewrite. Nothing has been submitted.


## 2026-11-26 — Phase 0/1 foundation and milestone-1 vertical slice

**Implemented**
- Research: verified REA identity (`anthropics/rea` → 404; official `morluto/rea`, MIT; owner confirmed), audited
  CLI-Anything (Apache-2.0) and the MCP TS SDK v2 / spec 2026-07-28; license census of all dependencies.
- Created private repository `O-MetaMatrixLabs-O/CAPFORGE` (the account is a GitHub *user* account, not an organization).
- pnpm/TypeScript monorepo; Capability Specification v0.1; engine (intake, inspection, synthesis, sandbox, harness, policy,
  audit, validation, compiler); jq adapter; MCP bridge; registry; Fastify API; Next.js overview; CI.
- Vertical slice on jq: 28 options observed, 4 operations synthesized, 15/15 validation cases pass, external stdio MCP
  client discovers and invokes `jq.eval`, hash-chained audit record written.

**Decisions** — ADR-0001…0011. Notable: SDK v2 instead of v1 `@modelcontextprotocol/sdk`; TypeScript 6 instead of 7;
Biome instead of ESLint; database deferred; harness as declarative data rather than generated code.

**Rejected** — generated per-app harness code; raw "run command" MCP tool; microservices; Docker-dependent sandbox for v0.1;
copying REA/CLI-Anything code.

**What failed / resolved**
- Audit records contained raw argv, which would leak `--arg` values → replaced input-derived elements with digest placeholders; test asserts a secret never appears in the log.
- `biome migrate` rewrote `recommended: true` to `preset: "none"`, silently disabling lint → set `preset: "recommended"` and verified with a probe file that rules fire.
- Biome reformatted generated JSON Schemas, breaking the docs-sync test → excluded the generated directory from formatting.
- Next.js `next-env.d.ts` references `.next/types` → forge typecheck runs `next typegen` first; file git-ignored.
- Port 3100 on the shared dev box was serving another project → used a different port for manual dashboard verification.
- Help parser misses `--slurpfile name file` (single space before description) — accepted heuristic limitation, listed in RE-2.

**Incomplete** — see `docs/IMPLEMENTATION_STATUS.md`: no network/filesystem isolation, no API auth, no signing, no DB,
no automatic profile generation, no MCP HTTP/OAuth/broker, 10 of 11 dashboard modules Planned, no hardware/Pi testing.

**Next** — HAR-1 (sqlite3), SYS-1 (bubblewrap provider), RE-1 (REA engine), MCP-1/2, PLAT-1. See ROADMAP M2–M4.

### Local verification record (2026-11-26, Node 24.22.1, pnpm 10.34.6, jq 1.7, Linux x64)
`pnpm lint` clean · `pnpm typecheck` clean · `pnpm test`: 10 files, 46 tests passed · `pnpm demo`: 15/15 validation
cases, MCP client discovered 3 tools and invoked `jq.eval`, audit chain valid · `pnpm forge:build` succeeded ·
`pnpm audit`: no known vulnerabilities.

### CI verification record
PR #1, run 45909317827 (2026-11-26 ~17:10 CST): all 4 jobs green — Lint/typecheck/test on Node 22 and Node 24 (runner jq
1.7, demo 15/15), Forge dashboard build, dependency audit + CycloneDX SBOM artifact.

## 2026-12-02 — sqlite3 adapter (HAR-1 / M2 item a)

**Implemented**
- Second adapter targeting the real `sqlite3` CLI: intake, inspection (`-version`, `-help`, `.help` with provenance),
  profile-guided synthesis, sandboxed harness, validation, Capability Package, native MCP, redacted hash-chained audit.
- New permission class `schema` (CREATE/ALTER). Operations: `sqlite3.version`, `list_tables`, `table_info`, `query` (read),
  `execute` (write), `schema_change` (schema), `destructive`.
- Runtime enforcement (not labels only): workspace path confinement; fail-closed SQL classification (ADR-0012); read ops
  open the database `-readonly` with `PRAGMA query_only=ON`; destructive ops require grant + approval token, proven with
  an external MCP client on a throwaway DB copy.
- CI installs sqlite3 if missing and records `sqlite3 -version`. Help parser extended for single-dash long options.

**Decisions** — ADR-0012: lexer + SQLite EXPLAIN opcodes; no regex-only classification; `VACUUM INTO` rejected until
destination path confinement exists; `schema` as its own approval-required class.

**Rejected** — bundling Debian's GPL-2+ sqlite3 package; importing `better-sqlite3` just for `sqlite3_stmt_readonly`
(not exposed on `node:sqlite`); treating `DELETE FROM t WHERE 1=1` as destructive (syntactic WHERE only).

**What failed / resolved**
- `node:sqlite` `prepare("SELECT 1; SELECT 2")` silently keeps the first statement — leftover detection is done by a
  comment/string-aware splitter *before* any EXPLAIN or execution.
- sqlite3 was not installed on the dev box; installed 3.46.1 and required the same fallback in CI.

**Incomplete** — automatic profile generation (the sqlite3 profile is hand-written; inspection only gates flags);
VACUUM INTO; CREATE TRIGGER / VIRTUAL TABLE; general filesystem-write isolation; HTTP API adapter (remaining M2 (a)).

**Derivation measurement** — see `adapters/sqlite3/DERIVATION.md`. This number is intended for honest SBIR targets.

**Next** — HAR-2 (automatic profile generation), HTTP API adapter, SYS-1, RE-1.

## 2026-12-02 — Dependabot, gitleaks, license confirmation

**Implemented**
- Owner confirmed Apache-2.0 (ADR-0002). Dependabot alerts and security updates are enabled on the
  repository. Version-update config: weekly, grouped npm and GitHub Actions (`.github/dependabot.yml`).
- Secret scanning: GitHub's native scanner and private vulnerability reporting are unavailable on this
  private personal repo. CI runs a version-and-checksum-pinned gitleaks 8.30.1 binary over full history
  (`scripts/gitleaks.sh`, `.github/workflows/gitleaks.yml`). Optional local hook: `scripts/gitleaks-pre-commit.sh`.
- SECURITY.md: report by direct GitHub message to @O-MetaMatrixLabs-O while the repo is private; no
  email yet. Private vulnerability reporting will be enabled when the repo is public (owner approval).

**Rejected** — `gitleaks-action` (commercial license required for some accounts).

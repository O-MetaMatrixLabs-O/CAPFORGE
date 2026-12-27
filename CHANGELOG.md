# Changelog

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versioning: [SemVer](https://semver.org/) (pre-1.0: minor = breaking).

## [Unreleased]

### Added (Windows sandbox: concurrency and crash leftovers, 2026-12-27)
- ACL grants and revocations of the Windows sandbox are serialized across processes with a named mutex (`Global\CAPFORGE.WinSandbox.Acl.v1`, falling back to `Local\` when a global mutex cannot be created). A mutex abandoned by a crashed holder is taken over. Each call still adds and removes only its own per-run SID.
- Before each call creates its AppContainer profile or changes an ACL, CAPFORGE writes a lease file in `<CAPFORGE_HOME>/sandbox-leases` or `~/.capforge/sandbox-leases` (atomic temp file + rename). The helper records its own pid and creation time in the lease before creating the profile. The lease is deleted only after teardown finished.
- A sweep removes leftovers of calls whose Node process and helper are both dead: the dead SID's ACEs on the recorded paths, the profile, the scratch and control directories, and the lease. It runs before a sandboxed call when any lease file exists, and in `capforge doctor` on Windows, which reports what it removed. Leases of running calls and unreadable lease files are left alone.
- The compiled helper is published into its cache with a hard link, so concurrent first builds never replace a helper another process may be running.
- Tests: 8 new platform-independent unit cases and 3 new Windows cases (concurrency, crash-leftover cleanup with a live control lease, no lease after a normal call).
- Still unverified: Windows 10/11 desktops and standard (non-admin) users.

### Changed (Windows sandbox: Chocolatey tools, 2026-12-27)
- Chocolatey `.exe` shims are resolved to the real executable without running the shim. Intake pins the real executable (path and sha256). The AppContainer provider resolves shims again at launch, so packages pinned to a shim earlier still run. A shim that cannot be resolved safely (missing target, target outside the sibling `lib` directory, non-executable target, baked-in command) is refused.
- DLLs that sit next to the executable and are named in its import or delay-load import tables are granted read/execute for the call, and the grants are removed afterwards.
- The jq "environment is minimal" validation case allows `LOCALAPPDATA`, which the Windows AppContainer launch needs in the target environment.
- `doctor`'s advice for a tool that fails inside the Windows sandbox no longer says Chocolatey shims are unsupported.
- The Windows CI sandboxed `capforge demo` is a gating step. On PR #18 it passed: jq 16/16, sqlite3 17/17, 10/10 checks.
- Still unverified: Windows 10/11 desktops and standard (non-admin) users.

### Added (Windows sandbox, first slice, 2026-12-16)
- **Windows execution provider `appcontainer`** (ADR-0015), now the default on Windows. Each call runs in a fresh, per-run AppContainer: Low integrity, no capabilities, and only `internetClient` for the `network` class. A Job Object limits it to 32 processes, plus per-process memory and job-wide CPU time, with kill-on-close and UI restrictions. The process is created suspended, assigned to the job, then resumed. Only the standard handles are inherited. Per-run ACL grants go on the executable, the mounts and the scratch directory, and are removed afterwards.
  - The Win32 part is a small C# helper (`packages/engine/src/sandbox/windows/capforge-winsandbox.cs`). It is compiled on first use with the `csc.exe` of .NET Framework 4.x that ships with Windows, so there is no binary in the repository and no new dependency.
  - It fails closed like bubblewrap (`SANDBOX_UNAVAILABLE` / `SANDBOX_FAILED`).
- `capforge doctor` and the preflight start the Windows sandbox once and refuse with the reason if it does not work. `doctor` warns when a tool is found but does not run inside the sandbox. `demo` and the dashboard's environment check name the Windows sandbox.
- Tests:
  - `tests/sandbox/windows-escape.test.ts`: 17 cases on a real Windows runner, with "teeth" wherever safe, refusing to skip in CI.
  - `packages/engine/src/appcontainer.test.ts`: 21 platform-independent cases.
  - The existing Windows CI job runs both, plus a doctor self-check and an informational sandboxed demo. No new CI job was added.
- **Not done (see ADR-0015):**
  - Files Windows grants to ALL APPLICATION PACKAGES (System32, Program Files) stay readable.
  - Host ACLs are modified during a call.
  - Chocolatey `.exe` shims (so jq and sqlite3 from Chocolatey) do not run inside the sandbox yet.
  - No PE dependency resolution.
  - Node.js targets cannot spawn children inside it.
  - No syscall filter.
  - Tested only on GitHub's windows-latest runner as admin.

### Added (clean, easy-to-use dashboard, 2026-12-03)
- **Forge dashboard rebuilt** (`apps/forge`), read-only, real data only. Pages: Overview (health, sandbox, packages, recent calls, environment checks), Packages (search, permission-class badges, validation, binary pin), Package detail (operations with schemas, permission class, approval requirement, validation cases pass/fail per operation, checksum and pin details, known limitations, the commands to use it), Activity (REST and MCP audit logs merged, outcome, permission class, sandbox provider and isolated flag, filters, hash-chain verdict per log) and Status (the status matrix plus which dashboard modules are real). The eight modules with no backend are listed collapsed as Planned and are never links.
- Design system in one stylesheet: colour, spacing and type tokens; text, muted and accent colours checked against WCAG AA in a unit test; visible keyboard focus, skip link, tone never conveyed by colour alone (glyph plus text); layout holds down to 800 px wide (sidebar becomes a top bar below 980 px).
- Honest states: an unreachable API, a package that is not installed, an empty registry, an empty log, a corrupt log and a broken hash chain each have their own message. Empty states give the exact command to run (`capforge forge jq`, ...). A broken chain or an unreadable log is never shown as "no records".
- Security: per-request CSP nonce with `strict-dynamic` (no `unsafe-inline` or `unsafe-eval` for scripts in production), `frame-ancestors 'none'`, `nosniff`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, no `X-Powered-By`; favicon; still bound to 127.0.0.1. No UI action executes or approves anything (there is no approval flow yet).
- API for the dashboard: `GET /api/environment`; `GET /api/packages/:name?version=` returns integrity, location and the version list; `GET /api/audit` merges `rest.jsonl` and `mcp.jsonl`, verifies each file's chain and reports unreadable files. `/api/health` adds `platform` and `sandbox.detail`.
- Tests: 46 unit and component tests for the dashboard (`apps/forge/lib`, `apps/forge/app`), server tests for the new endpoints and audit view, and 22 Playwright end-to-end tests in Chromium against real servers (seeded, empty, tampered log, API down, layout widths, headers, keyboard). CI's `forge` job installs Chromium and runs them on Linux. `pnpm test:e2e`, `pnpm forge:start`.
- Screenshots of the real dashboard (README refreshed, 2026-12-03).

### Fixed
- Stale sandbox wording in user-facing package metadata and jq errors, spotted on the dashboard after PR #7. The jq and sqlite3 **Known limitations** no longer describe a process-level sandbox or call filesystem isolation "Planned (ADR-0007)". They now describe bubblewrap (ADR-0013) on 64-bit Linux, and say the jq filter guard and sqlite3 path guard are defense in depth and the only protection when the sandbox is off or on Windows/macOS. The `FILTER_DENIED` message for a blocked jq `import` (and the other module/file builtins) said "because the sandbox does not yet isolate filesystem reads"; it now says the guard is defense in depth on top of the OS sandbox, and the only protection when the sandbox is off. Packages already installed keep the old text until they are re-forged (`capforge forge jq`, `capforge forge sqlite3`).

### Changed
- **The API server's default state directory is now the CLI's (`~/.capforge/cli`)**, so packages installed with `capforge forge` and calls made through `capforge serve` show up in the dashboard. It was `~/.capforge/server`. Anything installed there before must be forged again, or run the server with `CAPFORGE_HOME=~/.capforge/server`.
- `GET /api/audit` no longer hides an unreadable log behind an empty list.
- Biome: `noDescendingSpecificity` is off for the dashboard stylesheet (the cascade order is deliberate).

### Added (one-command experience, 2026-12-03, PR #8)
- **`capforge` CLI** (`apps/cli`, no new dependencies): `doctor`, `forge <jq|sqlite3>`, `serve`, `mcp-config`, `list`, `inspect`, `demo`, with real `--help` for every command. Friendly errors (`capforge: CODE: message` + hints, no stack trace unless `--debug`), documented exit codes 0-5, startup preflight (Node version, sandbox) with actionable messages. Reference: `docs/cli/README.md`.
- `capforge doctor` diagnoses the Linux sandbox (bubblewrap, `prlimit`, a real self-test, and exact fixes when user namespaces are blocked) and on Windows/macOS says the sandbox is unavailable and how `--no-sandbox` works.
- `capforge mcp-config` prints Claude Desktop / Cursor / VS Code configuration with absolute paths (Windows backslashes and spaces are JSON-escaped; no shell involved). `--no-sandbox` is added only on request and warned about.
- `capforge demo` / `pnpm demo`: jq and sqlite3 end to end (discover, validate, package, serve over MCP stdio, call through a real MCP client, audit-chain check), idempotent, 10 checks. Replaces `scripts/demo-vertical-slice.ts`.
- `capforge-mcp` and `capforge serve` share `runMcpServe` (`packages/bridge-mcp/src/serve.ts`): coded, friendly errors instead of stack traces.
- Windows CI job (`windows-latest`): lint, typecheck, the platform-independent tests, CLI smoke, `demo --no-sandbox`, `mcp-config`, with the sandbox explicitly off. Linux CI also runs the CLI smoke and the new demo.
- ADR-0014: Windows sandbox research (AppContainer, Job Objects, Windows Sandbox, WSL2). Research only; nothing implemented.
- New tests: CLI unit and command tests, CLI end to end (`tests/integration/cli-e2e.test.ts`), Windows path and reserved-name tests, a portable-registry test.

### Fixed (found by the first real Windows run)
- Package integrity check compared `documentation\README.md` with the forward-slash keys in `checksums.json`: every package failed to load on Windows. File keys are now normalised to `/`.
- Help parsing failed on CRLF output (`.` does not match `\r`), so no options were observed on Windows.
- A timeout did not end Windows "shim" executables (Chocolatey installs a shim that starts the real tool): the real process kept the output pipes open. Timeouts and output-cap kills now use `taskkill /T /F` on Windows.
- **sqlite3 3.54 returned `[]` with exit 0 for `sqlite3.query`.** With `-bail`, sqlite3 3.54 runs the first SQL `-cmd` and silently skips the statement argument. The adapter passed `-cmd "PRAGMA query_only=ON"`; it was removed (read-only enforcement is `-readonly`; the `.explain off` dot-command is unaffected). Found because the validation cases failed on the Windows runner (sqlite3 3.54.1) and reproduced on Linux with the same version; Linux CI had 3.46.1. A regression test asserts no SQL goes through `-cmd`. Adapter version 0.1.1.
- jq `eval` with no `input` returned `[]`: it now fails with `INPUT_REQUIRED` unless `nullInput` is true (audit leftover). jq adapter 0.1.1.
- Executable intake on Windows: `.exe`/`.com` lookup (no `.cmd`/`.bat`: they need a shell), `SystemRoot`-based minimal environment, reserved device names and trailing dots rejected in workspace paths, `.gitattributes` forces LF.
- Registry index stores package paths relative to the registry root (old absolute indexes are still read), so a registry directory can be moved. The executable pin inside a package is still per machine (no `rebind` yet).
- Tests that used POSIX tools (`/bin/echo`, `/usr/bin/env`) now use the Node binary or are Linux-only by design.
- Stale "15 cases" figures for jq updated to 16; `sqlite3.query` descriptions and ADR-0012 no longer claim `PRAGMA query_only=ON`.

### Security (sandbox milestone, 2026-12-03, ADR-0013)
- **OS sandbox for every target process.** On Linux, inspection probes, tool calls and the SQL `EXPLAIN` probe run inside bubblewrap: an empty root with only the executable and its ELF interpreter/libraries bound read-only (resolved by parsing ELF headers, never by running `ldd`), private `/proc`, minimal `/dev`, a 64 MiB tmpfs `/tmp`; user/mount/pid/ipc/uts/cgroup/network namespaces; `--disable-userns`, `--cap-drop ALL`, `--new-session`, `--die-with-parent`, `--clearenv`; a seccomp-BPF denylist of 51 syscalls on x86_64 and 48 on aarch64 (iopl, ioperm and uselib do not exist there) (EPERM; x32 and foreign architectures refused); `prlimit` inside the sandbox for address space, CPU seconds, 64 open files, no core dumps and 32 processes.
- Per-call policy from the permission class: the workspace is mounted only for workspace-guarded operations, read-only unless the operation is write/schema/administrative/destructive (which run only after policy and approval). Network only for the `network` class.
- **Fail closed:** the sandbox is required by default on every platform. Missing bwrap/prlimit, a non-Linux host, a non-64-bit-ELF executable, or a sandbox that does not start → `SANDBOX_UNAVAILABLE` / `SANDBOX_FAILED`, audited with `note: "refused: nothing was executed"`. **Breaking:** machines without bubblewrap (including all macOS/Windows hosts) can no longer run targets unless they opt out.
- Development opt-out: `CAPFORGE_SANDBOX=off` or `capforge-mcp --no-sandbox`. Prints a WARNING, shows in `/api/health` (`sandbox.mode`) and in every audit record.
- Audit records carry `sandbox` (provider, isolated, network, seccomp, mounts with ro/rw; optional note). The JSON Schema is regenerated.
- Permanent escape corpus (`tests/sandbox/escape.test.ts`, 20 cases) and policy tests (`tests/sandbox/policy.test.ts`, 14 cases), with "teeth" controls that show each attack succeeding with the sandbox off. CI installs bubblewrap, relaxes Ubuntu 24.04's AppArmor user-namespace restriction on the runner, and refuses to skip these tests.

### Changed
- jq validation case "environment is minimal" now ignores `PWD`, which bubblewrap always sets (to the private `/tmp`).
- `Harness`, `inspectLocalCli` and the SQL classifier default to the bubblewrap provider (`defaultExecutionProvider()`), which honours `CAPFORGE_SANDBOX`.

### Fixed (audit 2026-12-03, "Reliable core")
- Audit log: appends take a cross-process file lock (`<log>.lock`) and re-read the last record under it, so any number of processes (several `capforge-mcp` servers, the REST server) can share one log and the hash chain stays valid. Previously each process cached the last hash and forked the chain. A corrupt last line now fails closed (`AUDIT_CORRUPT`) instead of silently starting a new chain. The lock coordinates cooperating local processes; it is not a security boundary.
- REST `POST /api/targets/:id/package`: parallel requests no longer 500 (`EEXIST`). Version allocation, compile and install run under a registry build lock; build directories are unique and removed afterwards. Registry index writes are atomic (temp file + rename), installs stage then rename, and index updates are locked. "Latest" now means the highest semantic version (was: last installed).
- REST: the cached harness is keyed by package version, so a newly installed version is used on the next call (was: stale harness until restart).
- REST + sqlite3 works out of the box: packaging a sqlite3 target seeds `workspaces/<package>/demo.db` (once, never overwriting existing data) and the response includes `workspace`. Previously the seeded database lived in a different directory from the one the harness served.
- MCP: tools that can never succeed as configured are no longer listed: approval-gated operations that are not pre-approved (`--grant '*'` without `--approve`) and operations that need a workspace when `--workspace` is missing. The server instructions and a stderr line say what was left out and why.
- SQL read classifier: statements whose plans only write to SQLite's own temporary b-trees are accepted as reads (`SELECT DISTINCT … ORDER BY`, window functions, recursive CTEs, `IN (subquery)`); a write to any persistent table or index, a write transaction, or any schema/file-level/trigger opcode is still rejected. Every refusal now says why and what to do instead. New error code `SQL_ERROR` for statements SQLite itself cannot prepare (syntax error, unknown table), distinct from `SQL_REJECTED` (policy). `EXPLAIN …` through `sqlite3.query` now returns JSON rows instead of a parse failure.
- SQL hardening found while building the corpus: `PRAGMA name(value)` setter forms (for example `PRAGMA query_only(0)`) were classified as reads (not exploitable: databases are opened `-readonly` and only one statement runs); they are now rejected. Schema-qualified read pragmas (`PRAGMA main.table_info(t)`) work. `edit()` and `fts3_tokenizer()` are blocked like the other file/extension functions.
- REST error handling: malformed or empty JSON → 400 `INVALID_JSON`; wrong content type → 415 `UNSUPPORTED_MEDIA_TYPE` (`text/plain` is no longer silently parsed); body over 1 MB → 413 `BODY_TOO_LARGE`; unknown route → 404 `NOT_FOUND` in the standard error shape. These were 500 `INTERNAL` or an unstructured Fastify body. Client errors are logged at info, not error.

### Added
- `withFileLock` (engine): advisory cross-process lock with stale-owner recovery, used by the audit log and the registry.
- Permanent SQL mutation/evasion corpus (`tests/helpers/sql-corpus.ts`, 97 statements) run through the classifier and end to end through the real sqlite3 harness with a byte-identical-database assertion.
- Coverage: `@vitest/coverage-v8` (devDependency), `pnpm test:coverage`, a CI job summary (`scripts/coverage-summary.ts`). Measured only: there is no threshold.

### Fixed (audit 2026-12-03, "Truth and safety")
- jq: `import`, `include`, `modulemeta`, `get_search_list` and `input_filename` are rejected in filters of `jq.eval` and `jq.eval_to_artifact` (new `execution.guards.jqFilter`; error `FILTER_DENIED`). Previously a `read` operation could read any readable `.json`/`.jq` file through jq's module system. This is a stopgap, not filesystem isolation. Packages forged before this change do not carry the guard and must be re-forged.
- REST: the caller-set `approved` field is removed. A body containing `approved` is rejected (400 `APPROVAL_NOT_SUPPORTED`) and operations that need approval are refused (403 `APPROVAL_REQUIRED`) until a real approval flow exists. **Breaking** for any client that sent `approved`.
- Forge dashboard `dev`/`start` bind `127.0.0.1` only (previously all interfaces).
- Default state locations are absolute and independent of the working directory: `capforge-mcp` audit/artifacts now default to `$CAPFORGE_HOME` or `~/.capforge/mcp` (was `./.capforge/...`), and the API home defaults to `~/.capforge/server` (was `./.capforge/server`). The MCP startup line prints the audit path.
- Docs corrected: audit and approval claims, jq "no host files" claim, packages-are-trusted-code note, registry description (no export), stale funding and testing notes, GitHub account described as a personal user account, README screenshot marked with its capture date.

### Added
- sqlite3 adapter (`adapters/sqlite3`): intake and inspection of the real CLI (`-version`, `-help`, `.help`), seven operations across `read` / `write` / `schema` / `destructive` permission classes, workspace path confinement, fail-closed SQL classification (ADR-0012), validation against real sqlite3, native MCP exposure, and redacted audit records. Destructive operations require an explicit grant and approval token and are tested on a throwaway database copy.
- Capability Specification: `schema` permission class (approval-required); `json` result mode; `sql-ident` argv token; `execution.guards` for workspace paths and SQL class enforcement; optional additional inspection probes.
- Help parser support for sqlite3-style single-dash long options (`-readonly`, `-safe`, …).
- `capforge-mcp --workspace` for allow-listed database directories.

### Security
- Read operations open databases with `-readonly`, `-safe`, `-nofollow`, and `PRAGMA query_only=ON`.
- Multi-statement SQL, dot-commands, ATTACH, `load_extension`, and `VACUUM INTO` are rejected before spawn.
- Dependabot version updates (weekly, grouped npm and GitHub Actions) in addition to already-enabled alerts and security updates.
- CI secret scan with a version-and-checksum-pinned gitleaks binary over full git history, plus an optional local pre-commit hook. GitHub's native secret scanning and private vulnerability reporting are not available on this private personal repository; SECURITY.md now directs reports to a direct message to @O-MetaMatrixLabs-O until the repository is public (owner approval required). No security email is published yet.
- ADR-0002: owner confirmed Apache-2.0 on 2026-12-02.


## [0.1.0] — 2026-11-26

### Added
- Capability Specification v0.1 (`@capforge/capability-spec`): evidence, target identity, operations with permission classes, capability maps, adapter profiles, validation reports, package manifests, audit records; JSON Schema export.
- Engine: local-CLI intake with sha256 pinning; sandboxed `--version`/`--help` inspection with evidence; profile-guided synthesis; declarative harness runtime; deny-by-default policy with approval gates; hash-chained JSONL audit; validation against the real target; Capability Package compiler + integrity loader.
- jq adapter profile (4 operations, 15 validation cases).
- Native MCP server (`capforge-mcp`, MCP SDK v2, stdio) with capability filtering, structured output, annotations and resources.
- Local file registry; Fastify control-plane API; Next.js Forge Overview dashboard.
- CI: lint (Biome), typecheck, tests on Node 22/24, vertical-slice demo, dashboard build, `pnpm audit`, CycloneDX SBOM.
- Documentation: architecture, threat model, 11 ADRs, research (REA, CLI-Anything, MCP, licensing), whitepaper draft, business and funding research, roadmap, engineering journal.

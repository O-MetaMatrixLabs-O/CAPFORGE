# Development

## Prerequisites

- Node.js **24** (22.18+ also supported; both are tested in CI). Native TypeScript type stripping is required (ADR-0011).
- pnpm 10 (`corepack enable` picks the version pinned in `package.json`).
- `jq` 1.7.x on `PATH` (the vertical-slice target): `apt-get install jq` / `brew install jq`.
- Linux with **bubblewrap** and util-linux `prlimit` (the OS sandbox, ADR-0013): `sudo apt install bubblewrap`.
  The sandbox is **required by default**; without it every target call fails with `SANDBOX_UNAVAILABLE`.
  - Ubuntu 23.10+/24.04 restrict unprivileged user namespaces through AppArmor; bwrap then fails with `SANDBOX_FAILED`
    ("setting up uid map: Permission denied" or similar). Either allow them system-wide
    (`sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0`, which is what CI does on its throwaway runner,
    and which weakens a host hardening measure), or add an AppArmor profile granting `userns` to `/usr/bin/bwrap`
    (narrower; see Ubuntu's documentation on unprivileged user namespace restrictions).
  - Windows: a per-run AppContainer + Job Object (ADR-0015, first slice). It needs `csc.exe` from .NET Framework 4.x
    (part of Windows 10/11) to build its helper on first use, and must be able to change the ACLs of the target
    executable and workspace. Chocolatey's `.exe` shims are resolved to the real program, which is pinned and run inside it. `capforge doctor` checks all of this.
  - macOS / 32-bit ARM: there is no sandbox implementation. For development only
    you can run without it: `capforge <command> --no-sandbox`, `CAPFORGE_SANDBOX=off pnpm test` (PowerShell:
    `$env:CAPFORGE_SANDBOX="off"; pnpm test`) or `capforge-mcp --no-sandbox`. This prints a WARNING, `/api/health` reports
    `sandbox.mode: "off"`, and every audit record says `sandbox.provider: "process", isolated: false`. With the sandbox
    off, the escape corpus in `tests/sandbox/` is skipped locally (it fails instead when `CI` or
    `CAPFORGE_REQUIRE_SANDBOX_TESTS=1` is set). Never use the opt-out with untrusted targets.
  - `CAPFORGE_BWRAP=/path/to/bwrap` selects a specific bwrap; if that path does not exist, calls are refused (no
    fallback).

## Clone, install, verify

```bash
git clone https://github.com/O-MetaMatrixLabs-O/CAPFORGE.git && cd CAPFORGE
pnpm install
pnpm lint && pnpm typecheck && pnpm test
pnpm capforge doctor            # what is installed and what is missing, with fixes
pnpm demo                       # jq + sqlite3 end to end (add --no-sandbox on Windows/macOS)
```

## Run the platform locally

```bash
pnpm capforge forge jq          # install a package (the CLI and the API share one state directory, ~/.capforge/cli)
pnpm server                     # API on http://127.0.0.1:4317 (state in ~/.capforge/cli unless CAPFORGE_HOME is set)
pnpm forge:dev                  # dashboard on http://127.0.0.1:3000 (loopback only; no auth; read-only)
pnpm forge:build && pnpm forge:start   # the production build of the same dashboard

# forge a package through the API
curl -s -XPOST localhost:4317/api/targets -H 'content-type: application/json' -d '{"adapter":"jq"}'
curl -s -XPOST localhost:4317/api/targets/<id>/package
curl -s -XPOST localhost:4317/api/packages/jq-capabilities/operations/jq.eval/invoke \
  -H 'content-type: application/json' -d '{"input":{"filter":"length","input":[1,2,3]}}'
```

Environment variables:

| Variable | Default | Meaning |
| --- | --- | --- |
| `CAPFORGE_HOME` | `~/.capforge/cli` (API and `capforge` CLI) / `~/.capforge/mcp` (`capforge-mcp`) | Registry, audit and artifact state. Absolute and independent of the working directory; a relative value is resolved once against the current directory |
| `CAPFORGE_HOST` / `CAPFORGE_PORT` | `127.0.0.1` / `4317` | API bind (non-loopback refused unless `CAPFORGE_ALLOW_REMOTE=1`) |
| `CAPFORGE_REST_ALLOW` | `read` | Permission classes the REST surface may execute |
| `CAPFORGE_API_URL` | `http://127.0.0.1:4317` | Dashboard → API (read on the dashboard's server, never exposed to the browser) |

### The dashboard (`apps/forge`)

Read-only: it shows what is on this machine and never runs a tool or approves anything. Pages: Overview, Packages (and one
page per package), Activity (the audit log with filters) and Status. Design tokens, spacing and type scale live in
`apps/forge/app/globals.css`; helpers that map API data to what the pages show live in `apps/forge/lib/` (unit tested).
The server components fetch from `CAPFORGE_API_URL`; if the API is down, every page says so instead of showing anything.
A per-request CSP nonce is set in `apps/forge/proxy.ts` and the other security headers in `apps/forge/next.config.ts`.

```bash
pnpm test                                # unit and component tests, including apps/forge/lib and apps/forge/app
pnpm forge:build && pnpm test:e2e        # Playwright smoke tests against real servers (see TESTING.md)
npx playwright install chromium          # once; on Linux CI also add --with-deps
```

## Serve a package over MCP

```bash
node packages/bridge-mcp/src/bin/capforge-mcp.ts --package <dir> \
  [--grant jq.eval,jq.version | '*'] [--allow read,write] [--approve jq.eval_to_artifact] \
  [--audit <home>/audit/mcp.jsonl] [--artifacts <home>/artifacts] [--principal name] \
  [--no-sandbox]   # development only: run targets without the OS sandbox (loud, audited). <home> = $CAPFORGE_HOME or ~/.capforge/mcp
```

Several servers may share one audit file: appends are file-locked and the hash chain stays valid across processes. The lock is advisory and meant for processes on one machine (do not put the log on a network filesystem). MCP tools that could never succeed as configured (approval-gated without `--approve`, workspace-needing without `--workspace`) are not listed; the startup line on stderr says which were left out.

Operations that need approval are not invocable over REST (no approval flow yet); use `--approve` on the MCP server. The dashboard binds `127.0.0.1` only; to expose it deliberately run `pnpm --filter @capforge/forge exec next start -p 3000 -H <address>` and put authentication in front of it.

Inspect interactively with the official inspector: `npx @modelcontextprotocol/inspector node packages/bridge-mcp/src/bin/capforge-mcp.ts --package <dir>`.

## Layout and conventions

See [ARCHITECTURE.md](ARCHITECTURE.md). Packages export `src/index.ts`; imports use `.ts` extensions; no enums/namespaces.
Derived docs (`docs/IMPLEMENTATION_STATUS.md`, `specs/capability-specification/schemas/*.json`) are regenerated with
`pnpm docs:render`; a test fails if they are stale.

Runtime state goes under `.capforge/` (git-ignored). Do not use folders named `build`, `dist` or `out` for anything you
want to keep.

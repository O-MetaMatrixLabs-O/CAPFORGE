# CAPFORGE — Capabilities Forge

**Discover what software can do, turn it into verified, permissioned capabilities, and expose them to AI agents over
native MCP.** An open-core infrastructure project by MetaMatrix Labs LLC. Status: **pre-alpha (v0.1.0, private)**.

CAPFORGE combines evidence-based software discovery (inspired by [REA](https://github.com/morluto/rea)), real-application
harness methodology (inspired by [CLI-Anything](https://github.com/HKUDS/CLI-Anything)) and the
[Model Context Protocol](https://modelcontextprotocol.io) around one shared intermediate representation: the
**CAPFORGE Capability Specification**. One capability implementation, many protocol surfaces, one set of controls.

## What works today (verified in CI against a real application)

The first-milestone vertical slice runs end to end on **jq** (MIT). A second adapter, **sqlite3**, extends the same pipeline with workspace-confined databases and fail-closed SQL classification (read / write / schema / destructive), including grant-and-approval gating for destructive operations:

1. **Intake** — `jq` is resolved to an absolute path and pinned by sha256.
2. **Inspection** — `--version` and `--help` run in the OS sandbox (bubblewrap on Linux, see below); 28 options are parsed into evidence with provenance.
3. **Capability map** — an adapter profile proposes operations; only those whose required options were *observed* are offered.
4. **Harness** — a declarative argv-template runtime executes the real binary (no shell, typed I/O, timeouts, limits) inside a per-call bubblewrap sandbox.
5. **Package** — a Capability Package (`manifest.yaml`, schemas, permissions, tests, validation report, checksums).
6. **Validation** — 16 cases run against real jq (17 for sqlite3); operations become `verified` only if all their cases pass.
7. **Native MCP** — `capforge-mcp` serves the package's granted operations over stdio with the official MCP SDK v2.
8. **External client** — a separate MCP client process discovers and invokes `jq.eval`; ungranted write tools are invisible.
9. **Audit** — every call that reaches the harness appends a hash-chained JSONL record with digests and redacted argv. Calls that the MCP SDK rejects on input-schema validation before the harness runs are **not** audited yet (task MCP-4). Several processes may share one audit file (appends are file-locked).

## Quickstart

Needs Node >= 22.18 (24 recommended), pnpm 10, git, and the target tools `jq` and `sqlite3` on PATH.

**Linux** (the supported platform; the OS sandbox is on by default). Also `sudo apt install bubblewrap`:

```bash
git clone https://github.com/O-MetaMatrixLabs-O/CAPFORGE.git && cd CAPFORGE   # private repo: needs access
pnpm install
pnpm capforge doctor          # checks Node, pnpm, jq, sqlite3 and the sandbox; tells you exactly what to fix
pnpm demo                     # jq + sqlite3: discover -> package -> validate -> serve over MCP -> call -> audit
pnpm capforge forge jq        # install a package, then:
pnpm capforge mcp-config jq-capabilities     # ready-to-paste Claude Desktop / Cursor config
```

**Windows** (PowerShell). A first Windows sandbox exists: a per-run AppContainer + Job Object
([ADR-0015](docs/adr/0015-windows-sandbox-appcontainer.md), tested only on GitHub's Windows runner, with known gaps: files
Windows lets every app container read stay readable, and there is no syscall filter). jq and sqlite3 installed with
Chocolatey run inside it on the CI runner: CAPFORGE resolves the Chocolatey `.exe` shim to the real tool and pins that.
This has not been tried on a Windows desktop or as a standard user. The commands below still show `--no-sandbox`, which
means no isolation; leave it off to use the sandbox. `capforge doctor` says whether your tools run
inside the sandbox. Install the tools with `choco install jq sqlite -y` or `winget`:

```powershell
git clone https://github.com/O-MetaMatrixLabs-O/CAPFORGE.git; cd CAPFORGE
pnpm install
pnpm capforge doctor                         # warns that the sandbox is unavailable; does not fail
pnpm capforge demo --no-sandbox
pnpm capforge forge jq --no-sandbox
pnpm capforge mcp-config jq-capabilities --no-sandbox
```

What was verified on a real Windows machine: GitHub's `windows-latest` runner runs lint, typecheck, the
platform-independent tests, `capforge --help`, `doctor`, `demo --no-sandbox` and `mcp-config` in CI (see the
Windows job). Not verified: any real user Windows machine, other Windows versions, Claude Desktop or Cursor
launching the generated configuration, and (obviously) any Windows isolation. macOS is untested.

Full CLI reference, sample output and exit codes: [docs/cli/README.md](docs/cli/README.md).

```bash
pnpm test          # unit, integration, and external-client MCP tests (jq and sqlite3)
```

### OS sandbox (Linux)

Every target process (inspection probes, tool calls, the SQL `EXPLAIN` probe) runs inside a fresh
[bubblewrap](https://github.com/containers/bubblewrap) sandbox ([ADR-0013](docs/adr/0013-os-sandbox-bubblewrap.md)):
only the executable and its shared libraries are visible (read-only), no network, private pid/ipc/uts/mount/user
namespaces, all capabilities dropped, a seccomp denylist, resource limits including a process cap, and the workspace
mounted only when an operation needs it (read-only unless it is an approved write). If the sandbox cannot be set up the
call is refused (`SANDBOX_UNAVAILABLE` / `SANDBOX_FAILED`); nothing falls back silently. A permanent escape corpus
(`tests/sandbox/`) runs in CI.

What it does **not** do: it is not a VM. The host kernel is still the boundary (the seccomp filter is a denylist), the
process runs as your user id outside its namespace, there are no cgroup memory/IO limits, the `network` permission
class gets the unfiltered host network, and macOS, Windows and 32-bit ARM have no sandbox at all (calls are refused
unless you pass `--no-sandbox` / set `CAPFORGE_SANDBOX=off`, a loud and audited development opt-out). Linux aarch64 is implemented but has not
been run on ARM hardware. Install with `sudo apt install bubblewrap`; see [DEVELOPMENT.md](DEVELOPMENT.md).

Everything else in the mandate is tracked honestly in the [implementation status matrix](docs/IMPLEMENTATION_STATUS.md)
(also served at `GET /api/status` and shown in the dashboard). Most of the platform is **Planned**.

## The dashboard

A read-only view of what is on your machine: **Overview** (health, sandbox, packages, recent calls, environment checks),
**Packages** (search, permission classes, validation, binary pin, one page per package with every operation and its
schemas), **Activity** (every call with outcome, permission class and sandbox, filters, and a hash-chain verdict that
turns red if a log was edited) and **Status** (what is built and what is only planned). It cannot run a tool or approve
anything; the `capforge` command does that. Everything it shows comes from the local API; when the API is down it says so
instead of showing numbers. Empty pages tell you the command to run.

```bash
pnpm capforge forge jq     # the CLI and the API share one state directory (~/.capforge/cli)
pnpm server                # API on 127.0.0.1:4317
pnpm forge:dev             # dashboard on http://127.0.0.1:3000 (loopback only, no login: do not expose it)
```

![Forge Overview](docs/assets/forge-overview.png)

*Screenshot captured 2026-12-03 with Playwright from this build, against a state directory seeded by `e2e/seed.ts` (real jq package, real calls, bubblewrap on Linux). More: [packages](docs/assets/forge-packages.png), [package detail](docs/assets/forge-package-detail.png), [activity](docs/assets/forge-activity.png), [status](docs/assets/forge-status.png), [empty install](docs/assets/forge-empty.png), [tampered log](docs/assets/forge-tampered.png), [API down](docs/assets/forge-api-down.png). Verified in a real browser on Linux only; the Windows CI job builds and tests the code but does not run a browser.*

## Use a package from an MCP client

```bash
pnpm capforge forge jq
pnpm capforge mcp-config jq-capabilities      # prints JSON with absolute paths (add --no-sandbox on Windows/macOS)
```

Paste the JSON into your client's MCP configuration (Claude Desktop, Cursor, VS Code: `--format`). The standalone server
`packages/bridge-mcp/src/bin/capforge-mcp.ts --package <dir>` still works and takes the same options.

Defaults are least-privilege: only operations needing no approval are granted, only the `read` class is allowed. Audit logs and artifacts default to an absolute state directory (`$CAPFORGE_HOME`, else `~/.capforge/mcp`), not the directory the client launches the server from. Capability packages are **trusted code until signing exists**: a package carries the executable path, argv templates and permissions, and its checksums prove integrity, not who wrote it. Only serve packages you forged yourself.
`--grant`, `--allow read,write`, `--approve <op>` and `--workspace <dir>` (required for sqlite3 database paths) widen this explicitly.

## Repository map

| Path | Plane | Purpose |
| --- | --- | --- |
| `packages/capability-spec` | shared | Capability Specification v0.1 (Zod + JSON Schema) |
| `packages/engine` | Execution | intake, inspection, synthesis, sandbox, harness, policy, audit, validation, compiler |
| `packages/bridge-mcp` | Protocol | native MCP server + `capforge-mcp` CLI |
| `packages/registry` | Control | local, integrity-verified package registry |
| `apps/server` | Control | Fastify API (localhost-only) |
| `apps/cli` | Surface | the `capforge` command ([docs/cli](docs/cli/README.md)) |
| `apps/forge` | Control | Next.js dashboard (live data only) |
| `adapters/jq` | — | jq adapter profile (first target) |
| `adapters/sqlite3` | — | sqlite3 adapter profile (HAR-1 / M2) |
| `engines/`, `workers/` | — | REA engine provider and isolated workers (Planned; READMEs describe contracts) |
| `specs/` | — | specification, package format, execution contracts, MCP integration |
| `docs/` | — | architecture, ADRs, research, security, whitepaper, business, funding, journal |

## Documentation

[ARCHITECTURE](ARCHITECTURE.md) · [THREAT_MODEL](THREAT_MODEL.md) · [ROADMAP](ROADMAP.md) · [DEVELOPMENT](DEVELOPMENT.md) ·
[TESTING](TESTING.md) · [DEPLOYMENT](DEPLOYMENT.md) · [SECURITY](SECURITY.md) · [GOVERNANCE](GOVERNANCE.md) ·
[CONTRIBUTING](CONTRIBUTING.md) · [ADRs](docs/adr/README.md) · [Research](docs/research/README.md) ·
[Whitepaper](docs/whitepaper/CAPFORGE-whitepaper.md) · [Funding](docs/funding/) · [Journal](docs/journal/ENGINEERING_JOURNAL.md)

## License

Apache-2.0 — see [LICENSE](LICENSE), [NOTICE](NOTICE) and [ADR-0002](docs/adr/0002-license-apache-2.md).
REA and CLI-Anything are independent third-party projects; CAPFORGE contains no code from either.

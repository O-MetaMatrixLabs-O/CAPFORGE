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
6. **Validation** — 15 cases run against real jq; operations become `verified` only if all their cases pass.
7. **Native MCP** — `capforge-mcp` serves the package's granted operations over stdio with the official MCP SDK v2.
8. **External client** — a separate MCP client process discovers and invokes `jq.eval`; ungranted write tools are invisible.
9. **Audit** — every call that reaches the harness appends a hash-chained JSONL record with digests and redacted argv. Calls that the MCP SDK rejects on input-schema validation before the harness runs are **not** audited yet (task MCP-4). Several processes may share one audit file (appends are file-locked).

```bash
pnpm install
pnpm demo          # runs steps 1–9 and prints each artifact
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
unless you set `CAPFORGE_SANDBOX=off`, a loud and audited development opt-out). Linux aarch64 is implemented but has not
been run on ARM hardware. Install with `sudo apt install bubblewrap`; see [DEVELOPMENT.md](DEVELOPMENT.md).

Everything else in the mandate is tracked honestly in the [implementation status matrix](docs/IMPLEMENTATION_STATUS.md)
(also served at `GET /api/status` and shown in the dashboard). Most of the platform is **Planned**.

![Forge Overview](docs/assets/forge-overview.png)

*Screenshot captured 2026-11-26 from an earlier build; it has **not** been refreshed. It shows 1 package and 2 audit rows, and the status counts have changed since. The live dashboard (`pnpm server` + `pnpm forge:dev`) is the reference.*

## Use the jq package from an MCP client

```bash
pnpm demo                                     # forges .capforge/demo/package
node packages/bridge-mcp/src/bin/capforge-mcp.ts --package .capforge/demo/package
```

Client configuration (stdio), e.g. for Claude Desktop / Cursor:

```json
{ "mcpServers": { "capforge-jq": { "command": "node", "args": [
  "/abs/path/CAPFORGE/packages/bridge-mcp/src/bin/capforge-mcp.ts", "--package", "/abs/path/CAPFORGE/.capforge/demo/package"
] } } }
```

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

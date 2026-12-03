# Development

## Prerequisites

- Node.js **24** (22.18+ also supported; both are tested in CI). Native TypeScript type stripping is required (ADR-0011).
- pnpm 10 (`corepack enable` picks the version pinned in `package.json`).
- `jq` 1.7.x on `PATH` (the vertical-slice target): `apt-get install jq` / `brew install jq`.
- Linux recommended (`prlimit` from util-linux enables memory/CPU limits; on macOS those limits are skipped and reported
  as `resourceLimitsApplied: false`).

## Clone, install, verify

```bash
git clone https://github.com/O-MetaMatrixLabs-O/CAPFORGE.git && cd CAPFORGE
pnpm install
pnpm lint && pnpm typecheck && pnpm test
pnpm demo                       # full vertical slice against real jq
```

## Run the platform locally

```bash
pnpm server                     # API on http://127.0.0.1:4317 (state in ~/.capforge/server unless CAPFORGE_HOME is set)
CAPFORGE_API_URL=http://127.0.0.1:4317 pnpm forge:dev   # dashboard on http://127.0.0.1:3000 (loopback only; no auth)

# forge a package through the API
curl -s -XPOST localhost:4317/api/targets -H 'content-type: application/json' -d '{"adapter":"jq"}'
curl -s -XPOST localhost:4317/api/targets/<id>/package
curl -s -XPOST localhost:4317/api/packages/jq-capabilities/operations/jq.eval/invoke \
  -H 'content-type: application/json' -d '{"input":{"filter":"length","input":[1,2,3]}}'
```

Environment variables:

| Variable | Default | Meaning |
| --- | --- | --- |
| `CAPFORGE_HOME` | `~/.capforge/server` (API) / `~/.capforge/mcp` (`capforge-mcp`) | Registry, audit and artifact state. Absolute and independent of the working directory; a relative value is resolved once against the current directory |
| `CAPFORGE_HOST` / `CAPFORGE_PORT` | `127.0.0.1` / `4317` | API bind (non-loopback refused unless `CAPFORGE_ALLOW_REMOTE=1`) |
| `CAPFORGE_REST_ALLOW` | `read` | Permission classes the REST surface may execute |
| `CAPFORGE_API_URL` | `http://127.0.0.1:4317` | Dashboard → API |

## Serve a package over MCP

```bash
node packages/bridge-mcp/src/bin/capforge-mcp.ts --package <dir> \
  [--grant jq.eval,jq.version | '*'] [--allow read,write] [--approve jq.eval_to_artifact] \
  [--audit <home>/audit/mcp.jsonl] [--artifacts <home>/artifacts] [--principal name]   # <home> = $CAPFORGE_HOME or ~/.capforge/mcp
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

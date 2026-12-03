# Deployment

**Status: local workstation only.** CAPFORGE v0.1 has no authentication, so it must run on a trusted single-user host and
bind to loopback (enforced by `apps/server/src/main.ts`).

## Supported today

| Mode | How | Notes |
| --- | --- | --- |
| Local workstation (Linux, macOS) | `pnpm install && pnpm server` (+ `pnpm forge:build && pnpm --filter @capforge/forge start`) | Linux: bubblewrap OS sandbox required (`apt install bubblewrap`); macOS has no sandbox and refuses target calls unless `CAPFORGE_SANDBOX=off` |
| MCP stdio server for an agent | `node packages/bridge-mcp/src/bin/capforge-mcp.ts --package <dir>` | Launched by the MCP client; no network listener |
| Raspberry Pi (arm64) | Same as Linux; Node 24 ships arm64 builds | **Not yet tested on hardware** |

## Planned (not implemented)

- **Docker Compose** (API + dashboard + worker), once execution providers exist (ADR-0007) — the API container must not
  be the sandbox. Before shipping images, resolve the LGPL `sharp/libvips` obligation (docs/research/LICENSING-AND-DEPENDENCIES.md).
- Hosted/multi-user: authentication, PostgreSQL (ADR-0004), Streamable HTTP MCP with OAuth.
- Cloud deployment guides.

See [docs/deployment/README.md](docs/deployment/README.md) for the hardening checklist that gates any non-local deployment.

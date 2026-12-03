# engines/ — analysis engine providers (Planned)

Analysis engines implement `AnalysisEngine` (`packages/engine/src/interfaces.ts`): read-only discovery that returns
CCS `Evidence` and observed interface elements for a target.

| Engine | Status | Notes |
| --- | --- | --- |
| `cli-probe` (built in, `packages/engine/src/inspect.ts`) | Verified | `--version` / `--help` probes in the sandbox |
| `rea` | Planned (RE-1) | Run `rea-agents@<pinned>` (https://github.com/morluto/rea, MIT) as an external MCP server inside the sandbox; map REA Evidence kinds to CCS; preserve REA evidence ids and stated limitations. No REA code is vendored. |
| `man-page`, `openapi`, `mcp-introspection` | Planned | Documentation and protocol-based discovery |

Engines never execute operations; operating software is the harness's job (analysis vs. operation separation).

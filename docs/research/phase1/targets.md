# Additional Phase I targets

**Date:** 2026-12-02 (America/Chicago)
**Status:** Recommendations. No new adapter work is authorized by this document alone.

The baseline already includes two local CLIs with different *data* models but the same *architecture* (process + argv + stdout):

| Target | Architecture | License | Why it is already in the set |
| --- | --- | --- | --- |
| **jq 1.7** | Pure functional CLI, no durable state | MIT | Vertical slice on `main` (PR #1) |
| **sqlite3 3.46.1** | Stateful local database, destructive SQL, permission classes enforced at runtime | Public domain (SQLite blessing) | Adapter from PR #2 (`e8fe322`), now on `main` |

Phase I needs at least two *additional* targets whose interfaces are not "another local CLI help page." The recommendations below are open-source, have a realistic local test environment, and stress different parts of the pipeline.

## Recommended (primary): 2 additional targets

### 1. Self-hosted Gitea (HTTP / OpenAPI)

- **Architecture:** HTTP API with an official OpenAPI 3.0.3 description, authentication, and a large operation surface including destructive repository and admin actions. This is *not* a local CLI.
- **License:** MIT, as stated on the official API documentation (opened 2026-12-02: [Gitea API 28.4.0](https://docs.gitea.com/api/)) and the upstream project [go-gitea/gitea](https://github.com/go-gitea/gitea). Confirm the exact release tag's LICENSE at experiment start and pin it.
- **Local test environment:** official binary or container, ephemeral instance, disposable admin token, fixture organizations/repos. No connection to a production host. Tests use the real server, not a mock of the API.
- **What it tests:** structured-spec intake (OpenAPI) vs help-text intake; auth-bearing operations; permission classification at HTTP method + path granularity; whether a generator merely wraps every path (OpenAPI-to-MCP style) or produces a *policy-aware, validated* subset. A useful contrast class is tools that already generate MCP servers from OpenAPI (see [related-work-and-novelty.md](related-work-and-novelty.md)).
- **Risks:** large surface (hundreds of operations — the 28.4.0 docs list, among others, 222 repository operations). Must *not* treat every path as a capability. Token leakage, CSRF-like misuse, and destructive delete/reseed operations. **Requires the sandbox / egress workstream** before any generator is pointed at a network service. Pin the image digest. Do not use a public GitHub.com token or a personal production Gitea.

### 2. An existing open-source MCP server, consumed through a CAPFORGE broker

- **Architecture:** the target is already an MCP server (tools/resources already shaped for agents). CAPFORGE would not parse `--help`; it would import the tool list, classify and filter it, validate selected tools against a real backend, and re-expose a *policy-governed* subset with audit. This tests the planned MCP broker path (`IMPLEMENTATION_STATUS`: "MCP client / broker for external servers" is Planned).
- **License and pin:** choose a **pinned, MIT (or similarly permissive) reference or well-known OSS server** at experiment start after a license and dependency audit. Candidates to evaluate (not yet selected or audited for this experiment): servers historically published under [modelcontextprotocol/servers](https://github.com/modelcontextprotocol/servers) (page opened 2026-12-02; pin a specific commit and LICENSE, the landing page alone is not an audit). Do not use a proprietary or unreviewed third-party server.
- **Local test environment:** stdio or local streamable HTTP, no standing credentials, fixture workspace.
- **What it tests:** whether CAPFORGE's value remains when discovery is "easy" (the tools already exist). The research question becomes classification, validation honesty, least-privilege re-exposure, and audit — not help parsing.
- **Risks:** the broker does not exist yet (implementation is part of the workstream). Supply-chain risk of a third-party server. Confused-deputy / tool-name collision. Must not blindly federate tools (contrast with gateways such as IBM ContextForge).

## Recommended if budget allows (third, incremental)

### 3. `git` CLI

- **Architecture:** still a local CLI (so not a *new* architecture), but a stateful, destructive, everyday tool (`reset --hard`, `clean -fdx`, `push --force`) with a large subcommand tree rather than a flat flag list.
- **License:** GPL-2.0. Wrapping via subprocess (no linking) is the intended posture; confirm at experiment start. Do not vendor git sources.
- **Local test environment:** throwaway repositories only; never a human working tree.
- **What it tests:** subcommand discovery, destructive classification, and a stronger CLI test than jq/sqlite3 without adding HTTP.
- **Risks:** accidental destruction if workspace confinement or sandboxing is wrong; huge interface; GPL compliance review. Treat as *incremental*, not as one of the two required architectural contrasts.

## Considered and not recommended as Phase I primaries

| Candidate | Reason to defer |
| --- | --- |
| Desktop / GUI via an accessibility API | High engineering risk, fragile drivers, weak reproducible oracles; better as a Phase II exploration than a Phase I acceptance target |
| Proprietary IDA / Hopper / JEB via REA | License and distribution blockers already documented in the REA audit; out of scope for a public Phase I method study |
| A public SaaS API (GitHub.com, Slack, …) | Credential, terms-of-service, and egress risk; not a local test environment |
| A tiny self-written Petstore | Too toy-like to support a generality claim; Gitea is real software with a published spec |
| Prometheus or other local HTTP APIs | Viable *alternatives* if Gitea is too heavy; not needed if Gitea is scoped to a documented subset of operations (for example repository + issues, excluding site admin) |

## Scoping rule

For Gitea (and git, if used), pre-register a **subset** of operations for official metrics. The subset must still include read, write, and destructive examples. Expanding to the full surface is a stretch goal, not the acceptance criterion. This avoids inflating "discovered endpoints" into fake capability counts — the same taxonomy rule as the 103 sqlite3 elements.

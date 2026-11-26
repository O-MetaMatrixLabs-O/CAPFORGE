# 0003. Technology stack

- Status: Accepted
- Date: 2026-11-26

## Context
Mandate §6 proposes Node.js/TypeScript/Fastify, Next.js, SQLite/PostgreSQL with Drizzle, the official MCP TypeScript SDK,
Docker/Podman, Vitest, Docker Compose — "do not accept this stack blindly".

## Evaluation (versions current on 2026-11-26)

| Component | Choice | License | Why | Rejected alternatives |
| --- | --- | --- | --- | --- |
| Runtime | Node.js 24 LTS (22.18+ supported) | MIT | Official MCP SDK is TypeScript-first; REA also runs on Node; native TS type stripping (ADR-0011); arm64 builds for Raspberry Pi | Python (CLI-Anything's choice; weaker MCP SDK parity at v2, two-language core), Go/Rust (slower iteration, SDKs less mature) |
| Language | TypeScript **6.0.3** | Apache-2.0 | Last JS-API compiler line; Next.js type-checking and editor tooling rely on the JS API | TS 7.0 (native Go compiler) — released, but ecosystem integration (Next.js build type-check) not yet verified; revisit at M2 |
| Package manager | pnpm 10 workspaces | MIT | Strict dependency isolation (no phantom deps), fast, lockfile | npm workspaces (looser), Turborepo/Nx (unnecessary at this size) |
| HTTP API | Fastify 5 | MIT | Schema-based validation, low overhead, `inject()` testing, official MCP middleware package exists for later Streamable HTTP | Express (slower, weaker validation), Hono (good, but Fastify's plugin/validation model fits a control plane) |
| UI | Next.js 16 + React 19 | MIT | Server components fetch the API server-side (no browser-exposed API), mature | Vite SPA (would expose the unauthenticated API to the browser), SvelteKit |
| Schemas | Zod 4 → JSON Schema; Ajv 8 (2020-12) at runtime | MIT | One source for types + JSON Schema export; Ajv validates spec-defined schemas the code never saw at compile time | TypeBox (fine, but Zod is what the MCP SDK and REA use) |
| Tests | Vitest 5 | MIT | Fast, ESM/TS native | Jest (ESM friction) |
| Lint/format | Biome 2 | MIT/Apache-2.0 | One fast binary, few deps (supply-chain surface) | ESLint + typescript-eslint + Prettier (~100+ transitive deps) |
| Database | Deferred | — | See ADR-0004 | — |
| Isolation | Process sandbox now; Docker/Podman/bubblewrap providers next | — | See ADR-0007 | — |

## Consequences
- No build step for Node packages (ADR-0011); Next.js builds only the dashboard.
- Node 22 and 24 are tested in CI.

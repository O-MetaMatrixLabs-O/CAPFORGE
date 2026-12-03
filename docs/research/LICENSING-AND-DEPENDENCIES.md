# Licensing and dependency assessment

Assessed 2026-11-26. Re-run with `pnpm licenses list --prod` and `pnpm audit` (CI runs `pnpm audit --audit-level high`
and produces a CycloneDX SBOM artifact).

## 1. Reference projects

| Project | License | How CAPFORGE uses it | Obligations today |
| --- | --- | --- | --- |
| REA (`morluto/rea`) | MIT (+ third-party notices incl. GPLv3/GCC RLE for a Windows addon) | Methodology reference; planned external engine via MCP | None (no code copied, nothing redistributed). If REA is ever redistributed, preserve its `LICENSE` and `THIRD_PARTY_NOTICES.md`. |
| CLI-Anything (`HKUDS/CLI-Anything`) | Apache-2.0 (some harness `setup.py` files say MIT) | Methodology reference | None (no code copied). Cite the project and paper when describing methodology. |
| MCP specification | Apache-2.0 (transitioning from MIT); docs CC-BY-4.0 | Protocol implemented via the SDK | Attribution if spec text is quoted. |
| jq (vertical-slice target) | MIT | Invoked as an external process; never bundled | None. Packages record jq's license in the manifest. |

## 2. Direct runtime dependencies

| Package | Version | License | Used by | Why |
| --- | --- | --- | --- | --- |
| `zod` | 4.6.7 | MIT | capability-spec | Specification schemas, types, JSON Schema export |
| `ajv` | 8.20.0 | MIT | engine | JSON Schema 2020-12 validation of operation I/O at runtime |
| `yaml` | 2.9.1 | ISC | engine | `manifest.yaml` read/write |
| `@modelcontextprotocol/server` | 2.4.0 | Apache-2.0 | bridge-mcp | Official MCP server SDK |
| `@modelcontextprotocol/client` | 2.4.0 | Apache-2.0 | tests, demo (dev) | Official MCP client SDK |
| `fastify` | 5.12.8 | MIT | apps/server | Control-plane HTTP API |
| `next`, `react`, `react-dom` | 16.4.6 / 19.3.1 | MIT | apps/forge | Dashboard |

Dev-only: `typescript` 6.0.3 (Apache-2.0), `vitest` 5.1.2 (MIT), `@biomejs/biome` 2.6.9 (MIT OR Apache-2.0), `@types/*` (MIT).

## 3. Transitive production license census (`pnpm licenses list --prod`)

| License | Packages | Notes |
| --- | --- | --- |
| MIT | 55 | — |
| Apache-2.0 | 7 | — |
| ISC | 5 | — |
| BSD-3-Clause | 4 | `fast-uri`, `light-my-request`, `secure-json-parse`, `source-map-js` — attribution on redistribution |
| 0BSD | 1 | `tslib` |
| CC-BY-4.0 | 1 | `caniuse-lite` (data) — attribution |
| **LGPL-3.0-or-later** | 1 | `@img/sharp-libvips-linux-x64`: optional native dependency of Next.js image optimization (dynamically loaded libvips). Not used by CAPFORGE code. **If a container image or binary distribution ships it, LGPL notice + relinking obligations apply.** Mitigation options before any distribution: set `images.unoptimized` and exclude `sharp` from the production image, or comply with LGPL. Tracked in ROADMAP M3. |

No GPL/AGPL/SSPL or "source-available" licenses in the production tree. `pnpm audit`: **no known vulnerabilities** at assessment time.

## 4. CAPFORGE's own license

**Apache-2.0** — see [ADR-0002](../adr/0002-license-apache-2.md). Summary: permissive (maximizes adoption by
agent/tool builders), explicit patent grant and patent-retaliation clause (important for infrastructure that companies
embed), compatible with every dependency above, identical to the MCP SDK v2 and CLI-Anything licenses, and keeps an
open-core path open (commercial add-ons can live in separate repositories under separate terms without relicensing the core).

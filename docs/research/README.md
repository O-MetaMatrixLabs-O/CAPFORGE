# Research

Phase 0 research for CAPFORGE, gathered on **2026-11-26** from primary sources (repositories, package registries,
specifications). Commit SHAs are recorded so findings can be re-checked. Star counts and similar numbers are
point-in-time readings, not endorsements.

REA identity: **`https://github.com/morluto/rea`** (MIT, npm `rea-agents`) — the mandate's `anthropics/rea` URL returns
404; the owner confirmed `morluto/rea` on 2026-11-26.

| Document | Subject |
| --- | --- |
| [mandate/CAPFORGE-engineering-mandate.md](mandate/CAPFORGE-engineering-mandate.md) | Owner's founding mandate, REA URL corrected to morluto/rea (changelog at top) |
| [REA.md](REA.md) | Engineering-team audit of REA: provenance, architecture patterns, limits, integration plan |
| [REA-verification-and-audit.md](REA-verification-and-audit.md) | Full technical and licensing audit of morluto/rea at v6.10.1 (owner-confirmed) |
| [rea-audit/](rea-audit/) | Audit evidence: npm license inventories, npm audit JSON, MCP tool catalog, server info |
| [CLI-ANYTHING.md](CLI-ANYTHING.md) | Engineering-team audit of HKUDS CLI-Anything |
| [CLI-Anything-audit.md](CLI-Anything-audit.md) | Research-team CLI-Anything audit (independent pass) |
| [MCP.md](MCP.md) | MCP spec versions and the official TypeScript SDK (SDK decision input) |
| [MCP-spec-and-registries.md](MCP-spec-and-registries.md) | MCP 2026-07-28 changes, governance, registries |
| [LICENSING-AND-DEPENDENCIES.md](LICENSING-AND-DEPENDENCIES.md) | License review of references and every dependency |
| [SYNTHESIS.md](SYNTHESIS.md) | What CAPFORGE adopts, adapts and rejects |
| [sources.md](sources.md) | Every external URL consulted, with access result |
| [IMPORTED-DRAFTS-README.md](IMPORTED-DRAFTS-README.md) | Index of the research/whitepaper/funding drafts imported into `docs/` |
| [phase1/](phase1/README.md) | NSF SBIR Phase I research design (2026-12-02): sqlite3/jq baseline, taxonomy, hypothesis, experiments, benchmarks, targets, novelty, roadmap. Not a funding submission. |

The two independent passes on REA and CLI-Anything are kept side by side deliberately; where they disagree, the
discrepancy should be resolved in an issue rather than silently edited.

# I. Commercialization, Revenue Model and Licensing Considerations

**Status:** Recommendation draft. Not legal advice — have counsel review before choosing a licence or signing contributor terms.

## 1. Dependency and ecosystem licence review (checked 2026-11-26)
| Component | Licence (observed) | Use in CAPFORGE | Constraint |
|---|---|---|---|
| MCP spec & TypeScript SDK v2 (`@modelcontextprotocol/server`/`client`) | Apache-2.0 (project transitioning from MIT; new contributions Apache-2.0) | Linked library | Keep NOTICE; Apache-compatible |
| REA (`morluto/rea`) | MIT | External provider via MCP/CLI | Attribution if code reused (none planned) |
| CLI-Anything | Apache-2.0 | Methodology; optional import adapter | NOTICE if files reused |
| Ghidra | Apache-2.0 | External provider (subprocess) | — |
| radare2 | Mostly LGPL-3.0; some GPL parts (per COPYING.md) | External provider (subprocess) | Don't statically link/ship builds without review |
| Rizin | LGPL-3.0 | External provider | Same |
| JADX | Apache-2.0 | External provider | — |
| Frida | wxWindows Library Licence 3.1 | Optional dynamic provider | Review before bundling |
| IDA, Hopper | Commercial | User-supplied only | Never bundled |
| Fastify | MIT | Backend | — |
| Next.js | MIT | Frontend | — |
| Drizzle ORM | Apache-2.0 | DB | — |
| Vitest | MIT | Tests | — |
| Docker Compose | Apache-2.0 | Deployment | — |
| Target applications (e.g., GPL desktop apps) | Varies | Invoked as separate processes | Subprocess invocation generally ≠ derivative work, but **each target needs review**; capability packages must record target licence |

## 2. Licensing recommendation
- **Community core: Apache-2.0.** Matches the MCP SDK's direction, is compatible with MIT/Apache dependencies, includes an explicit patent grant, and keeps CAPFORGE eligible for OSI-licence-requiring funders (Sovereign Tech Fund, NLnet, FLOSS/fund).
- **CCS specification text:** CC-BY-4.0 (as MCP does for docs) so others can implement it freely; schema files Apache-2.0.
- **Contributions:** Developer Certificate of Origin (DCO) rather than a CLA initially — lower friction. Note the trade-off: a DCO alone does not grant MetaMatrix Labs relicensing rights; if dual-licensing is ever needed, a CLA would be required for future contributions.
- **Commercial modules:** separate repositories under a commercial licence; they *extend* the core through public interfaces and never fork it.
- **Trademark:** register/protect "CAPFORGE" name and logo separately from code licence (trademark policy in GOVERNANCE.md).
- **Not recommended for the core:** BSL/SSPL/"fair-code" licences — they reduce grant eligibility and community trust for infrastructure. Revisit only with evidence of hosted-service free-riding.

## 3. Edition model (proposed)
| Edition | Contents | Licence | Revenue |
|---|---|---|---|
| **Community** | CCS spec, compiler, local Engine + sandbox, MCP server/broker, CLI, TS/Python SDKs, package signing/verification, public registry client | Apache-2.0 | None (grants/sponsors) |
| **Professional (self-hosted)** | SSO/SAML/OIDC, RBAC, multi-tenant policy, central audit export (SIEM), private registry federation, approval workflows UI | Commercial | Per-seat or per-instance subscription |
| **Hosted CAPFORGE** | Managed registry + execution sandboxes | Service terms | Usage-based |
| **Enterprise** | Air-gapped deployment, LTS releases, support SLAs | Commercial | Annual contract |
| **Managed integration services** | Building/maintaining capability packages for customer applications | Services | Project/retainer |

**Line-drawing rule:** anything required for a single developer to build, validate, run and *securely* expose capabilities stays open. Security basics (sandbox, permission classes, audit log, signing) are never paywalled; *organisation-scale* governance is.

## 4. Commercialization risks
- Services revenue can crowd out product work; cap services at a defined share of engineering time.
- "Managed integration services" may make MetaMatrix look like an agency to some credit programs (e.g., Google for Startups excludes dev shops/consultancies/agencies).
- Hosted execution of untrusted software carries security and liability exposure; requires insurance, ToS, abuse handling before launch.
- No pricing should be published until design-partner feedback exists.

# D. Sponsor and Partnership Proposal (Template)

**Status:** Draft template (accuracy updated 2026-12-03). **Do not send** without Matthew's approval of the recipient and text. No partnerships exist today.

## 1. Who this is for
- Developer-infrastructure and cloud companies with startup or open-source programs.
- Organisations operating MCP gateways/registries (e.g., projects like IBM ContextForge, Docker MCP Gateway) where interoperability is mutually useful.
- Maintainers of open-source applications that could pilot an official capability package.
- Security-focused funders interested in governed agent tool use.

## 2. The proposal in brief
CAPFORGE is an early-stage, open-core project defining a Capability Specification — operations, schemas, side effects, permission classes, evidence and validation status — and a runtime that serves one validated implementation over MCP, CLI and SDKs. We are seeking:

| Tier (illustrative) | What the sponsor provides | What CAPFORGE provides |
|---|---|---|
| **Infrastructure partner** | Cloud credits or CI capacity | Acknowledgement in README/docs; public build reports |
| **Design partner** | One application or internal workflow to pilot; engineering feedback | A capability package for that application, validation report, joint write-up (if both agree) |
| **Interoperability partner** | Technical contact, test environment | Conformance tests between CAPFORGE packages and the partner's registry/gateway |
| **Project sponsor** | Recurring sponsorship (GitHub Sponsors/Open Collective) | Transparent budget reporting; roadmap input (non-binding) |

Sponsorship does not buy control over the open-source roadmap, the specification, or security disclosure timing.

## 3. Pilot structure (design partners)
1. Scoping call; confirm authorization to analyse/operate the target software.
2. CAPFORGE produces a capability map with status labels (verified / inferred / inaccessible / unsupported).
3. Agreed operations are packaged and validated against the partner's real environment.
4. Joint review of results and limitations. Publication only with written consent.

## 4. Draft outreach email (for Matthew to adapt and send himself)
> **Subject:** CAPFORGE — open capability specification for agent tool use (pilot inquiry)
>
> Hi <name>,
> I'm building CAPFORGE at MetaMatrix Labs: an open-core toolkit that turns analysis of an application into a validated, permission-classified capability package served over MCP, CLI and SDKs from one implementation. It's early — pre-alpha, with a local slice for two command-line tools (jq and sqlite3) working end to end using hand-written adapters, no users yet — and I'm looking for <one design partner / infrastructure support / interoperability testing> with <organisation>.
> Our technical whitepaper (draft) is here: <link>. Would you be open to a 30-minute call in the next few weeks?
> — Matthew Marinelli, MetaMatrix Labs LLC

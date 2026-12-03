# G. Twelve-Month Financial and Operational Roadmap

**Window:** Dec 2026 – Nov 2027 · **Status:** Plan. Dates are targets; financial items are applications, not expected receipts.

| Month | Engineering milestone (measurable exit) | Funding / business action | Spend profile |
|---|---|---|---|
| **Dec 2026** | Phase 0 docs merged; ADRs 0001–0005; CI green on main | Apply: AWS Activate Founders, Microsoft for Startups. Draft NSF Project Pitch. | S1 |
| **Jan 2027** | Phase 1 skeleton: Engine interface + Bridge MCP server stub with contract tests | **Submit NSF Project Pitch**; NLnet next deadline 2027-01-03 noted but low fit | S1 |
| **Feb 2027** | **M1 vertical slice**: one OSS app, ≥1 verified operation invoked by an external MCP client, audit record, real-backend test in CI | If invited: write NSF full proposal | S1 |
| **Mar 2027** | CCS v0.1 JSON Schema draft; package layout ADR | **NSF full proposal deadline 2027-03-04** (only with invitation); PESOSE 2027-03-02 (skip unless OSS ecosystem exists) | S1 |
| **Apr 2027** | Phase 2: ≥2 analysis providers (source scan + one external, e.g., REA via MCP) with provenance | Line up external security reviewer quotes | S1→S2 |
| **May 2027** | Phase 3: 3 apps × ≥5 verified operations | Design-partner outreach (template D), only with approval | S2 if funded |
| **Jun 2027** | Phase 4: reproducible, signed packages; signature verification tests | Google Cloud Start tier once public site + MVP exist | S2 |
| **Jul 2027** | Sandbox hardening; SBOM in CI; dependency audit gate | Alternate NSF deadline **2027-07-07** | S2 |
| **Aug 2027** | External security review; fix findings | — | S2 |
| **Sep 2027** | **Public OSS release** (Apache-2.0) — only with Matthew's explicit approval | Apply: GitHub Secure Open Source Fund; enable GitHub Sponsors / Open Collective; OpenAI Cybersecurity Grant (defensive scope) | S2 |
| **Oct 2027** | Phase 5: MCP broker with hash-pinned external tools; OAuth for HTTP transport | Evaluate accelerator (YC early decision) if team + demo warrant | S2/S3 |
| **Nov 2027** | Phase 7: EIDOLON adapter discovers and invokes a verified capability | 12-month review: funding status, burn vs. budget, go/no-go on raise | S2/S3 |

## KPIs (engineering, measurable, no market metrics)
- Verified operations count (by app, with dates).
- % of exposed operations with real-backend validation (target: 100%).
- CI pass rate on main; mean time to fix red builds.
- Open security findings by severity.
- Reproducible-build check pass/fail for packages.

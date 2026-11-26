# F. Preliminary 12-Month Development Budget

**Status:** Planning draft. **Every dollar figure below is an assumption**, not a quote, salary offer, or verified cost. Replace assumptions with real quotes/payroll data before using in any application. Federal (SBIR) budgets must follow the solicitation's cost rules (fee, TABA, indirect rates, U.S.-only work); this is **not** an SBIR-compliant budget.

## 1. Assumptions (labelled)
| ID | Assumption | Value used | Basis |
|---|---|---|---|
| A1 | Founder/lead engineer, fully loaded monthly cost | $12,000 / month | Planning placeholder — replace with actual compensation + payroll taxes/benefits |
| A2 | Systems & security engineer (1.0 FTE), loaded | $14,000 / month | Placeholder |
| A3 | Protocol (MCP) engineer, 0.5 FTE contractor | $7,000 / month | Placeholder |
| A4 | Technical writer / developer advocate, 0.25 FTE | $3,000 / month | Placeholder |
| A5 | External security review before first public release (one-time) | $25,000 | Placeholder — obtain ≥2 quotes |
| A6 | Legal: licence/AUP review, contributor policy, entity advice | $10,000 (Scenario 1: $5,000) | Placeholder |
| A7 | Compute: CI runners, sandbox hosts, staging (before credits) | $800 / month | Placeholder; may be partly offset by cloud credits (not assumed) |
| A8 | Tools/subscriptions (domains, email, code signing cert, monitoring) | $300 / month | Placeholder |
| A9 | Travel / conferences (e.g., MCP/AAIF events) | $6,000 / year | Placeholder |
| A10 | Contingency | 10% of subtotal (Scenario 2: remainder to $305k cap) | Planning convention |
| A11 | Commercial RE tools (IDA, Hopper) | $0 — not budgeted | Only if a funded use case needs them |

## 2. Scenarios (12 months)

| Line item | S1 Bootstrap (no salaries) | S2 Phase-I-sized (founder + 0.5 security) | S3 Seed team |
|---|---:|---:|---:|
| Founder/lead (A1 × 12) | — | 144,000 | 144,000 |
| Systems/security eng. | — | 84,000 (0.5 FTE × 12 at A2 rate) | 168,000 (A2 × 12) |
| Protocol eng. (A3 × 12) | — | — | 84,000 |
| Writer/DevRel (A4 × 12) | — | — | 36,000 |
| External security review (A5) | deferred | 25,000 | 25,000 |
| Legal (A6) | 5,000 | 10,000 | 10,000 |
| Compute (A7 × 12) | 9,600 | 9,600 | 9,600 |
| Tools (A8 × 12) | 3,600 | 3,600 | 3,600 |
| Travel (A9) | — | 6,000 | 6,000 |
| **Subtotal** | **18,200** | **282,200** | **486,200** |
| Contingency (A10) | 1,820 | 22,800 | 48,620 |
| **Total** | **20,020** | **305,000** | **534,820** |

Arithmetic check: S2 subtotal 144,000+84,000+25,000+10,000+9,600+3,600+6,000 = 282,200; S3 subtotal adds 84,000 (security at 1.0 FTE vs 0.5) +84,000 +36,000 = 486,200.

## 3. What each scenario buys (scope, not promises)
- **S1:** Founder-led M1 vertical slice and Phase 0–1; no external security review → **no public release** recommended.
- **S2:** M1 + Phases 2–4 for a small set of applications; external review before OSS release.
- **S3:** S2 plus MCP broker/auth (Phase 5), security hardening (Phase 6), docs and community work.

## 4. Not included
Office space; hardware purchases; marketing spend; hosted-service production infrastructure; insurance; accounting fees; taxes on grant income. Add as real numbers become available.

# A. CAPFORGE Funding Strategy

**Date:** 2026-11-26 (starting-position facts updated 2026-12-03 for accuracy) · **Status:** Draft for Matthew's review · Companion: `C-grant-opportunity-report.md`

## 1. Starting position (facts)
- MetaMatrix Labs LLC, U.S.-based. CAPFORGE is pre-release: private repository, pre-alpha code, **no users, no revenue, no outside capital**. What exists: a local vertical slice for two command-line tools (jq and sqlite3) whose adapter profiles and tests are written by hand; it runs end to end over MCP and REST and is exercised in CI against the real binaries. Not built yet: automatic profile generation, real filesystem/network sandboxing, an MCP client/broker, package signing, and API authentication.
- Most open-source funds researched require an *established, widely used* project (Sovereign Tech Fund, FLOSS/fund, PESOSE) or a European dimension (NLnet). Those are later-stage options.
- The best early non-dilutive fit is **NSF SBIR/STTR Phase I** (up to $305,000), which explicitly funds high-risk R&D at U.S. small businesses.

## 2. Principles
1. **Non-dilutive first**, while the core technical risk is unresolved.
2. **Evidence before asks.** Every application cites a working, reproducible demo and honest limitations; no projected metrics.
3. **Open source as an asset.** A permissive OSS core unlocks GitHub, OpenAI-defensive, PESOSE and FLOSS/fund pathways later.
4. **Don't distort the roadmap for a grant.** Only pursue programs whose scope matches the CAPFORGE plan.
5. **No commitments without approval.** Matthew approves every application, equity discussion and financial commitment.

## 3. Three-track plan
| Track | Instruments | Timing | Purpose |
|---|---|---|---|
| **1. Runway-light (now)** | AWS Activate Founders, Microsoft for Startups credits; later Google Start tier | Dec 2026 – Q1 2027 | Pay for CI, sandbox hosts, staging |
| **2. Core R&D (non-dilutive)** | NSF SBIR Phase I (Project Pitch → full proposal 2027-03-04 or 2027-07-07); OpenAI Cybersecurity Grant (defensive framing) | Q1–Q3 2027 | Fund 6–18 months of research on capability inference, validation and sandboxing |
| **3. Ecosystem & growth** | GitHub Secure OSS Fund, GitHub Sponsors/Open Collective, corporate sponsorship, design-partner pilots; YC or seed only if team/traction justify | Q2 2027 onward | Community sustainability, first commercial signals |

## 4. Gating milestones for each ask
| Ask | Required evidence |
|---|---|
| Cloud credits | Company website, business email, repo exists |
| NSF Project Pitch | Clear technical-risk statement; Phase 0 research docs; M1 plan |
| NSF full proposal | M1 vertical slice demonstrated (or documented blockers), threat model, commercialization plan |
| GitHub SOSF / OSS sponsors | Public Apache-2.0 repo, SECURITY.md, CI, at least one external contributor or user |
| Seed / accelerator | ≥3 applications with verified packages; design-partner interest documented in writing |

## 5. Risks
- **SBIR is competitive**; NSF estimates ~180 SBIR Phase I awards per year across all technology areas (NSF 26-510). Plan for rejection and resubmission.
- **Proposal caps** per company begin FY2027 under P.L. 119-83 (CRS IN12705) — coordinate submissions.
- **AI-written proposals**: NLnet requires AI disclosure and human-written proposals; Google screens for AI-generated websites. Matthew should author or substantially rewrite final submissions.

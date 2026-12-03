# Future LLC → C-Corporation Conversion: Costs, Benefits, and Triggers

**Prepared:** 2026-11-26. **Not legal or tax advice.** A CPA and a startup attorney must review any actual decision.
**Position (per Matthew, t3u): no restructuring is recommended now.** No documented business case exists today. This file sets out what would have to be true to justify a conversion later, and what it would cost, using only cited figures.

---

## 1. Why the question comes up
- **Y Combinator:** "We invest in **US, Canada, Cayman, and Singapore corporations**. If you haven't incorporated a company yet… we will help you do that if you are accepted." (https://www.ycombinator.com/deal, checked 2026-11-26.) The standard deal is **$500,000**: "$125,000… converts into a fixed 7%" plus "$375,000… on an uncapped MFN SAFE", with pro-rata rights. A U.S. **LLC** isn't a corporation, so it would have to convert or create a corporate parent *after* acceptance. YC's FAQ says you don't need to incorporate before applying (https://www.ycombinator.com/faq).
- **Venture capital generally:** most institutional startup investment and standard documents (priced preferred rounds, option plans) assume a corporation. (General market practice; no single authoritative source cited.)
- **SBIR does not require conversion.** LLCs are eligible (13 CFR 121.105(b)). See `sbir/eligibility-assessment.md`.

## 2. Verified costs (Delaware example; Matthew's state of formation is unknown)

| Item | Amount | Source (checked 2026-11-26) |
|---|---|---|
| Delaware Certificate of Conversion (LLC → DE corporation) | **$184** (+$9 per extra page) | https://corpfiles.delaware.gov/Corp_Forms/DE%20or%20Non-DE%20LLC%20to%20DE%20Corp.pdf |
| Delaware Certificate of Incorporation (filed at the same time) | **Minimum $109**; rises with authorized shares/par value | same |
| Delaware corporation franchise tax (annual) | **Minimum $175** (Authorized Shares method) or **$400** (Assumed Par Value Capital method), plus **$50** annual report fee; due March 1; $200 late penalty + 1.5%/month interest | https://corp.delaware.gov/frtax/ |
| Delaware LLC annual tax (only relevant if the LLC is currently a DE LLC) | **$400**/year, due June 1 | https://corp.delaware.gov/frtax/ |
| Example flat-fee legal package for an LLC→C-corp conversion | **$5,000**, about 20 business days. Includes structure advice, operating-agreement review, consents, certificates, bylaws, founder stock purchase agreements, IP assignment agreements, 83(b) forms, state filing fees. **Excludes** tax advice, the LLC's final tax return, complex profits interests, foreign qualification. | https://www.westaway.com/projects/llc-conversion-to-corporation (one firm's published price, not a market survey) |
| Self-serve incorporation tools | Clerky: "Due to the complexity of LLC conversions, we are currently unable to automate this process." | https://help.clerky.com/article/1740-what-if-i-already-have-an-llc |
| Not verified (state- and situation-dependent) | Home-state conversion or dissolution filings if the LLC isn't in Delaware; foreign qualification of the new DE corp in the home state; CPA fees for the final LLC return and conversion tax analysis; registered-agent fees | — |

**Rough floor from verified numbers:** about $293 in Delaware filing fees + about $5,000 in legal fees (one published flat fee) + at least $225/year in Delaware tax and report fees, **plus** unverified home-state, CPA and registered-agent costs. Treat **≥ $5,500 one-time and ≥ $225/year** as a lower bound, not an estimate.

## 3. Benefits (when they'd matter)

| Benefit | Detail | Source |
|---|---|---|
| **Eligibility for YC and most VC** | YC invests only in corporations in the listed jurisdictions | ycombinator.com/deal |
| **QSBS (IRC §1202) gain exclusion** | Only C-corporation stock can be QSBS. For stock acquired **after July 4, 2025**: **50%** exclusion after 3 years, **75%** after 4, **100%** after 5. Per-issuer cap **$15M** (indexed: **$15.48M for 2027**). Gross-assets ceiling **$75M** at issuance (**$77.39M for 2027**). | Perkins Coie analysis of OBBBA; Holland & Knight on Rev. Proc. 2026-35 (Nov 2026): https://www.hklaw.com/en/insights/publications/2026/11/irs-releases-2027-inflation-adjustments-to-section-1202-qsbs-limits ; statute: https://uscode.house.gov/us/usc/119-124/t26/s1202/ |
| QSBS timing after an LLC conversion | Holding period starts **at conversion**. Basis for §1202 is at least the FMV at conversion, so **appreciation before conversion is not excludable**. Only post-conversion growth qualifies. Converting *earlier* (while value is low) increases the QSBS-eligible portion. That's the main argument for not waiting too long *once a venture path is chosen*. | FBT Gibbons guide: https://fbtgibbons.com/guide-to-converting-partnerships-llcs-lps-into-c-corporation-issuers-of-qsbs-part-2/ ; 26 U.S.C. §1202(i) |
| Alternative without changing legal form | An LLC that **elects to be taxed as a C-corporation** can issue QSBS-eligible interests (per FBT Gibbons). This doesn't satisfy YC's "corporation" requirement, and VCs usually still expect a state-law corporation. | https://fbtgibbons.com/to-be-clearllcs-can-issue-qualified-small-business-stock-qsbs/ |
| Standard equity incentives | Stock options and RSAs with 83(b) elections are standard in corporations (the Westaway package includes founder RSPAs and 83(b)s) | westaway.com |

## 4. Costs and downsides (general considerations — confirm with a CPA)
- **Upfront and recurring fees** (§2).
- **Two layers of tax on profits:** C-corp income is taxed at the corporate level (federal rate 21% under IRC §11(b)) and again when distributed as dividends. An LLC taxed as a partnership or disregarded entity passes income **and early losses** through to the owners' personal returns, which can help while CAPFORGE is pre-revenue.
- **Administrative overhead:** board, bylaws, minutes, stock ledger, franchise-tax filings, 83(b) deadlines.
- **Hard to reverse:** converting a corporation back to an LLC is generally a taxable event (confirm with a CPA).
- **No benefit for SBIR, grants or cloud credits.** None of the programs researched in this folder requires a C-corp, except YC and the GitHub/Google tiers that need venture funding.
- **SBIR interaction after VC:** NSF doesn't fund companies majority-owned by multiple VC/PE/hedge funds (NSF solicitation-eligibility page). Taking venture money later could affect SBIR eligibility if outside funds jointly reach a majority.

## 5. Triggers that would justify revisiting (documented business case required)
Convert only when **at least one** of these is real and written down, with a CPA and attorney engaged:
1. **YC acceptance**, or a signed term sheet or SAFE from an institutional investor that requires a corporation.
2. A decision to **raise venture capital in the next ~6 months**, backed by investor conversations, not just intent. (Earlier conversion maximizes QSBS-eligible growth.)
3. **Hiring employees who need equity** (options) where LLC profits interests would be impractical.
4. **Company value growing meaningfully** while a venture or exit path is likely, so QSBS savings plausibly outweigh the costs above.
5. A strategic acquirer or major partner **requires** a corporate counterparty.

**Not triggers:** applying for SBIR, NSF PESOSE, cloud credits, GitHub Sponsors/Open Collective, state matching funds, or submitting a YC application (YC doesn't require incorporation to apply).

## 6. Decision path if a trigger occurs
1. Document the trigger (term sheet, acceptance letter, hiring plan).
2. CPA: tax analysis of conversion method (statutory conversion vs. a new corporation with asset/IP contribution), final LLC return, state tax.
3. Attorney: conversion documents, IP assignment to the corporation (including ownership of AI-assisted code), founder vesting, 83(b) within 30 days.
4. Recheck SBIR eligibility (ownership/control) and update SAM.gov, Research.gov and the SBA registry so the legal name and entity type match everywhere.
5. **Matthew gives explicit approval before any filing.**

## 7. Recommendation
**Don't convert now.** As of 2026-11-26 there's no investor commitment, YC acceptance, equity-compensated hire, or valuation event. Every non-dilutive path being pursued (NSF SBIR, credits, open-source sponsorships, state programs) works with the existing LLC. Revisit only when a §5 trigger is documented.

# Grants and Sponsorships That Don't Require a C-Corporation

**Checked:** 2026-11-26. **Nothing has been applied for or set up.** Every item is an external action that needs Matthew's explicit approval.
**Purpose:** funding paths for MetaMatrix Labs LLC / CAPFORGE that **keep the existing LLC** (Matthew, t3u). For each, the "LLC status" column says what the program's own rules say about entity type.

## 1. Non-dilutive federal and agency programs

| Program | Amount (verified) | Deadline / cadence (verified) | LLC status | Fit now | Source |
|---|---|---|---|---|---|
| **NSF SBIR Phase I** (NSF 26-510) | Up to **$305,000**; company lifetime up to $2M; no equity | Pitch anytime; full proposals **Mar 4, 2027**, **Jul 7, 2027**, then annual cycle | **Eligible.** "Business concern" explicitly includes LLCs (13 CFR 121.105(b)) | **High** (see `sbir/`) | https://www.nsf.gov/funding/opportunities/small-business-innovation-research-small-business-technology/nsf26-510/solicitation |
| **Other agencies' SBIR/STTR** (DoD, DHS, DOE, etc.) | Varies by agency/topic | Topic-based solicitations, searchable at SBIR.gov | Same SBA eligibility rules → LLC OK | **Medium.** Look for cybersecurity, software-assurance or AI-assurance topics; topics weren't individually verified | https://www.sbir.gov (Apply → Find Topics and Solicitations) |
| **NSF PESOSE** (NSF 26-506) | Track 1 max **$300,000**; Tracks 2–3 max **$1.5M** | Next deadline **Mar 2, 2027** (verified in C-grant-opportunity-report.md) | Open to for-profit organizations | **Low now**; needs an existing open-source product with an ecosystem | https://www.nsf.gov/funding/opportunities/pesose-pathways-enable-secure-open-source-ecosystems/nsf26-506/solicitation |
| **OpenAI Cybersecurity Grant Program** | Not stated | Rolling | No entity restriction found | **Medium**, with defensive framing only (offensive security excluded) | https://openai.com/form/cybersecurity-grant-program/ |

## 2. State programs (need Matthew's state; not guessed)

Matthew is in U.S. Central time, which covers all or part of AL, AR, IL, IA, KS, LA, MN, MS, MO, NE, ND, OK, SD, TN, TX, WI and parts of FL, IN, KY and MI. **Which state is MetaMatrix Labs LLC registered and based in?** State programs nearly always require the company to be based in, or relocate to, the state.

Common forms: **SBIR matching grants** (paid *after* a federal SBIR award), **Phase 0 / proposal-prep micro-grants**, and **free FAST/SBDC proposal help**. Examples in Central-time states:

| State | Program | Verified terms | Source quality |
|---|---|---|---|
| Kentucky | KY SBIR/STTR Matching Funds | Matches up to **$100,000** (Phase I) and **$150,000** (Phase II); reimbursable; for-profit SBIR/STTR awardees "based in, or willing to re-locate to, Kentucky"; two 8-week windows a year (usually Mar–Apr and Sep–Oct). KSEF micro-awards (formerly Phase 0) help with proposal costs. | Official: https://www.kyinnovation.com/sbir/ |
| Wisconsin | SBIR/STTR Matching Grant (WEDC via Center for Technology Commercialization) | Phase I match ≤50% of the federal award, capped at **$75,000**; Phase II ≤50%, capped at **$100,000**; must be a Wisconsin business or relocate within 90 days; FY26 pool $1,000,000 | Official: https://wedcazurecdn.blob.core.windows.net/public/OnlineDirectoryProgramGuidelines/EI_SBIR_FY26_PG.pdf |
| Iowa | IEDA "America's Seed Fund: Iowa" | $50,000 on top of a Phase I award, $25,000 on Phase II submission, plus proposal-assistance costs | **Secondary source only** (thegrantindex.com, updated 2026-11-18); verify on iowaeda.com |
| Tennessee | LaunchTN SBIR/STTR Matching Fund | Up to 50% of the award (max $100k Phase I / $300k Phase II); FY27 window closed Oct 16, 2026 | **Secondary source only**; verify on launchtn.org |
| Missouri, Oklahoma | — | Secondary sources report no state match, but free FAST/SBDC proposal help | **Secondary source only** |

All of these accept LLCs as far as the published criteria show ("for-profit company", "business"). **None pays before a federal award except Phase 0 micro-grants.** SBA's **FAST** program funds state organizations that help first-time SBIR applicants (https://www.sbir.gov/community/fast).

## 3. Open-source sponsorship and fiscal hosting (all LLC-compatible)

| Channel | Verified terms | LLC status / caveats | Fit |
|---|---|---|---|
| **GitHub Sponsors** | "No fees for sponsorships from personal accounts… 100%" goes to the recipient; **up to 6%** fee on sponsorships from organization accounts (3% card + 3% GitHub; invoicing saves the 3% card fee). The U.S. is a supported region. "Any organization that contributes to an open source project and legally operates in a supported region is eligible to become a sponsored organization." | `O-MetaMatrixLabs-O` is a personal GitHub **user** account, not an organization, so it would use an individual Sponsors profile; a "sponsored organization" profile would need a GitHub organization (a restructuring decision for Matthew, not assumed). How payouts relate to the LLC (income treatment, bank account) is **unverified** and needs a tax/legal check. Needs a public open-source project. | **Later**, after public release |
| **Open Source Collective** (fiscal host on Open Collective) | **10% host fee** on incoming funds, no other fees, no discounts; payment-processor fees extra. Eligibility: an OSI/FSF/DFSG-licensed project, "active development and meaningful impact", "hosted under an organizational repository, not a personal account", ideally 2+ admins. | Funds are held by a **nonprofit** for the *project*'s expenses, not as company revenue. This suits a community side of CAPFORGE (e.g. the open spec), less so the LLC's core product. Read OSC's Terms of Fiscal Sponsorship before relying on it for company-controlled projects. | **Later**, for an open spec/community fund |
| **GitHub Secure Open Source Fund** | **$10,000 per project** + $10,000 Azure credits; rolling; maintainer teams of max 2 people (from C-grant-opportunity-report.md) | Project-level, not entity-level | **Later**, after open-source release |
| **thanks.dev, Open Source Pledge** | Dependency-based and corporate-pledge funding (from C-grant report; terms not re-verified) | Project-level | Only after adoption |
| **FLOSS/fund** (Zerodha) | Up to $100k/yr; "very new projects or projects with minimal usage are not considered" (C-grant report) | Project-level | Not now |

## 4. Programs reviewed and judged poor fits (from C-grant-opportunity-report.md; reasons unchanged)
- **NLnet / NGI Zero:** needs a strong European dimension; most AI-related projects are out of scope.
- **Sovereign Tech Fund:** "We do not finance the development of prototypes."
- **Alpha-Omega (OpenSSF):** no open application process verified; targets critical, widely used projects.

## 5. Practical sequence that keeps the LLC
1. **Now ($0):** answer the SBIR eligibility questions; free registrations if Matthew approves; Project Pitch (with approval).
2. **Now ($0):** AWS Activate Founders and Microsoft for Startups credits (see infrastructure-credits.md).
3. **Matthew tells us the state** → check that state's Phase 0 and matching programs and the local FAST/SBDC partner.
4. **After public open-source release:** GitHub Sponsors (individual profile on the personal account; organization profile only if one is created), GitHub Secure Open Source Fund, OpenAI Cybersecurity Grant (defensive framing).
5. **After an SBIR award:** state matching funds (if available in Matthew's state).
6. **12–24 months, with an open-source community:** NSF PESOSE, FLOSS/fund, an OSC fiscal-hosted community fund.

## Open question for Matthew
- **Which state is MetaMatrix Labs LLC formed in, and where is it physically based?** (Determines state programs, SBDC/FAST partner, and SAM.gov address.)

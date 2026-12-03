# Infrastructure Credit Programs — CAPFORGE / MetaMatrix Labs LLC

**Checked:** 2026-11-26 (America/Chicago) on each program's official page. Terms change often, so recheck before applying. **Nothing has been applied for.** Every application below is an external action that needs Matthew's approval. Several programs also require a credit card on file, and **charges start automatically when credits run out or expire**.

**Applicant profile used:** U.S. LLC, self-funded (no outside investment assumed; **Matthew to confirm**), pre-release product, private repository. "LLC OK?" means the program's published criteria don't require a C-corp. Most say "incorporated", "legally registered", or "for-profit business", and an LLC is a registered legal entity. Where the wording is ambiguous, it is flagged.

## 1. Summary — best fits now

| Rank | Program | Realistic amount for a self-funded LLC | LLC OK? | Main blockers | Cost to apply |
|---|---|---|---|---|---|
| 1 | **AWS Activate Founders** | Starts at **$1,000**; "select participants" up to **$5,000** | Yes (no entity-type requirement stated) | AWS account on a **paid tier plan**; pre-Series B; founded ≤10 yrs | $0 |
| 2 | **Microsoft for Startups** | Starter credits on approval; **up to $5,000 after business verification**; up to **$150,000** unlocked over time with sustained Azure usage | Yes (no entity-type requirement stated) | Business verification | $0 |
| 3 | **Cloudflare for Startups** | **$10,000** tier for bootstrapped/self-funded (<$1M raised), valid 1 year | Yes ("for-profit business") | Needs **public website**, business email on that domain, public social/GitHub presence. "Funded within the last 12 months" is listed as a criterion, which is ambiguous for self-funded companies. Card on file; billed after expiry. | $0 |
| 4 | **NVIDIA Inception** | No cash; free program; partner cloud credits and preferred pricing via portal | Must be "officially incorporated"; an LLC is likely OK but **ambiguous wording** | Working website, pitch deck, <10 yrs old, "clear use case for NVIDIA technology" (weak for CAPFORGE); **consulting/outsourced dev firms excluded** | $0 |
| 5 | **Google for Startups Cloud — Start tier** | **$2,000** | Yes | Founded in the **past 2 years**, working MVP, "plans to seek venture funding soon"; active website (Google **screens for AI-generated sites**); email domain matching site; **dev shops/consultancies/agencies excluded**. Scale tiers ($200k–$350k) need verifiable venture funding; grants don't count. | $0 |
| 6 | **Vercel for Startups** | "Up to **$30,000** in Flexible Commitment Amount" | Not stated | Page doesn't publish self-serve criteria; appears partner/contact-driven | $0 |
| — | **GitHub for Startups** | $10,000 GitHub Enterprise credits | — | **Not eligible now:** requires affiliation with a GitHub for Startups partner **and outside funding**; "Non-equity credits do not qualify as outside funding." | — |
| — | **DigitalOcean Startups (Hatch)** | Varies, via partners | — | **Applications paused**; new program "scheduled to launch in early 2027" | — |
| — | **Oracle** | — | — | `oracle.com/startup` now redirects to the general OCI page. Oracle's new **Startup Growth Engine** ($5k–$60k OCI credits) is described for Latin America, UK/Europe, Israel and others, aimed at companies with validated products and customers. **No U.S. page found.** | — |

**Recommended order (once Matthew approves):** AWS Activate Founders and Microsoft for Startups first (low effort, no website prerequisite stated). Then Cloudflare and NVIDIA Inception once a real public website and business email on the company domain exist. Google Start tier only if founded within 2 years and venture funding is genuinely planned.

**Fit to CAPFORGE needs:** CI runners and sandboxed validation workers (VMs/containers), object storage for evidence bundles and packages, and a small staging host. The general-purpose clouds (AWS, Azure, GCP) cover this. Cloudflare covers Workers/R2/edge hosting but not general VMs. GPU-focused perks (NVIDIA) matter little for CAPFORGE today.

## 2. Program details

### AWS Activate
- **Tiers (verbatim):** "Activate Founders — Self-funded: Up to $5,000 USD… Start with $1,000 USD in Activate Credits. Select participants may qualify for additional credits up to $5,000." "Activate Portfolio — Pre-Series B: Up to $200,000… You must have an Organization ID (Org ID) from your Activate Provider, such as an accelerator, angel investor, and venture capital firm." "AWS Credits for AI Startups — Invite only, after Activate Portfolio."
- **Eligibility:** "Pre-series B, founded in the last 10 years, AWS Account on Paid Tier Plan, and either new to Activate Credits or requesting more credits than previously received."
- **How to apply:** Create an AWS Builder ID → choose tier → company details → link AWS account → decision in **5–10 business days**. Credits fall under the AWS Promotional Credit Terms.
- **Also listed:** Kiro Startup Credits for eligible startups without current Activate credits (amount not stated).
- **Link:** https://aws.amazon.com/startups/credits

### Microsoft for Startups
- **Amounts (verbatim FAQ):** "After you're approved… start building right away with Startup credits… and unlock up to $5,000 in Startup credits through business verification… Startups can unlock up to $150,000 in Startup credits over time as they build and scale on Azure."
- **Who it's for:** "early-stage startups building software products, including AI-powered and cloud-based applications… from idea and MVP stages." Using another cloud is fine.
- **Other benefits:** Microsoft Commercial Marketplace listing and co-sell (later stage).
- **Link:** https://www.microsoft.com/en-us/startups

### Google for Startups Cloud Program
- **Start tier:** "$2k… for startups founded in the past 2 years, with a working MVP, a clear business model, and plans to seek venture funding soon."
- **Scale tiers:** "$200K–$350k… verifiable Pre-Seed to Series A funding"; "non-venture funding like… government innovation programs, grants… do not qualify for the Scale tier." So **an SBIR award wouldn't unlock Scale.**
- **Exclusions:** "dev shops, consultancies or agencies"; regulated industries. **Website requirement:** active site describing company, team and product; "We screen for sites that are AI generated, and may reject your application if it contains a high volume of AI generated text, image, or other content." Email domain must match the site, and the GCP billing account must be administered by a user on that domain.
- **Decision:** usually 5–7 days.
- **Link:** https://cloud.google.com/startup

### Cloudflare for Startups
- **Tiers:** $10k (bootstrapped/self-funded, under $1M raised); $100k (<$5M raised, funded by an affiliated partner); $350k ($5M+ raised, affiliated partner). Credits last **one year**, no extensions; one-time per startup.
- **Criteria:** founded ≤10 yrs; "Funded up to Series B / Funded within the last 12 months"; building a tech product; public website; active on LinkedIn, X or GitHub; first-time applicant; "For-profit business with a business email matching your domain." Excludes consultancies, service agencies, MSPs, resellers.
- **Coverage:** Workers, Durable Objects, KV, D1, Queues, R2 (capped), Pages, etc. **Workers AI and AI Gateway are not covered for new startups (effective Dec 1).**
- **Cost and risk:** requires a valid payment method; "Upon expiration of credits, Cloudflare will bill your credit card on file." Grants Cloudflare the right to use the company name/logo in marketing.
- **Decision:** typically up to 48 hours.
- **Link:** https://www.cloudflare.com/forstartups/

### NVIDIA Inception
- "Inception is free. The program doesn't have application fees, membership fees, or equity requirements."
- **Criteria:** "maintain a working website, be officially incorporated, be less than 10 years old, have a clear use case for NVIDIA technology, and be actively operated by at least one founder." Excludes "Consulting and outsourced development firms", crypto, cloud providers, resellers, public companies. Revenue not required. A pitch deck is required with the application.
- **Benefits:** training (DLI codes), preferred pricing on select hardware, partner cloud credits through the portal (amounts not stated), VC network exposure.
- **Link:** https://www.nvidia.com/en-us/startups/

### Vercel for Startups
- "Vercel for Startups gives eligible teams up to $30,000 in Flexible Commitment Amount, Enterprise-tier access, and startup-focused support." Eligibility not published; "Contact the Startups Team". Relevant only if the CAPFORGE dashboard or docs site is hosted on Vercel.
- **Link:** https://vercel.com/startups

### GitHub for Startups (not eligible now)
- "$10,000 in GitHub credits to use across the full GitHub Enterprise platform for up to 12 months." "Eligible startups must be affiliated with a GitHub for Startups partner, have received outside funding (up to Series B or earlier), and be new to GitHub Enterprise." "Non-equity credits do not qualify as outside funding."
- **Separate and more relevant later:** the **GitHub Secure Open Source Fund** ($10,000 per project + $10,000 Azure credits; needs a public open-source project). See C-grant-opportunity-report.md and llc-compatible-grants-and-sponsorships.md.
- **Link:** https://github.com/enterprise/startups

### DigitalOcean Startups (paused)
- "Applications for our current cohort are temporarily paused as we prepare to launch an updated program experience in early 2027." The previous criteria were AI-native priority, ≤$10M raised, company website and matching email; service businesses excluded; GPU usage not covered by core credits.
- **Link:** https://www.digitalocean.com/hatch

### Oracle
- https://www.oracle.com/startup/ now loads the general OCI page (checked 2026-11-26). Oracle's Startup Growth Engine terms (https://www.oracle.com/europe/artificial-intelligence/startup-growth-engine/terms/) describe USD 5,000–60,000 in OCI credits for selected participants in "countries or territories designated by Oracle"; the regional pages found were Latin America, UK and Europe. **U.S. availability not found; treat as unavailable.**

## 3. Not yet verified (worth checking later)
- AI model-provider startup credits (e.g. Anthropic, OpenAI), useful for the model-assisted inference experiments. Programs and terms weren't verified in this pass.
- Cloud credits bundled with accelerators (e.g. YC partner perks), which only apply after acceptance.
- Free tiers (AWS Free Tier, GCP $300 trial, Oracle Cloud Free Tier, GitHub Actions minutes for public repos) aren't credit programs but may cover early CI. Terms not re-verified here.

## 4. Cautions
- Credits aren't cash and can't pay salaries; they don't count as "outside funding" for programs like GitHub for Startups or Google Scale.
- Most programs are **one-time per company**. Applying too early (before there's a website or MVP) can use up eligibility or lead to rejection.
- Set **billing alerts and budgets** on every cloud account before running sandbox workloads. Credits expire and overages get billed.

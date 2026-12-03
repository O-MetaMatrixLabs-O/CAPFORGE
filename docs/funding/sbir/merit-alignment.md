# CAPFORGE × NSF SBIR — Merit and Topic Alignment

**Prepared:** 2026-11-26. Honest assessment for internal planning; **not** submission text.
**Bottom line:** CAPFORGE has a **credible but not yet proven** research core. It fits NSF best if framed as research on *automatically inferring, validating and safely governing* software capabilities for AI agents, with measurable open questions. Framed as "a platform with connectors, an MCP server and a dashboard", it will read as product engineering, which NSF says it "does not fund".

---

## 1. What NSF is screening for (verified 2026-11-26)

From the Project Pitch suitability assessment (https://seedfund.nsf.gov/apply/project-pitch-information/). NSF says a "No" to **any** of these means the project is not a good fit:
1. **Breakthrough technical innovation:** "a fundamentally different approach… enabled by a novel methodology not currently addressed by existing solutions."
2. **Risky, unproven R&D:** "Feasibility must be unproven at the start of the project"; NSF wants "specific research methodology, experiments, prototypes, or tests"; "commercially aligned quantitative technical objectives."
3. **Big impact on nation and economy.**
4. **Technological defensibility:** "difficult to replicate, even by experts."
5. **Commercial potential:** a scalable business.
6. **Highly qualified, dedicated team.**

Full-proposal criteria (https://seedfund.nsf.gov/solicitation-merit-review/): **Intellectual Merit** and **Broader Impacts** (each judged on originality, plan quality with success measures, qualifications, and resources), plus **Commercial Potential** (market, durable technical advantage, business model, team, and whether NSF support is a catalyst).

---

## 2. CAPFORGE's genuine research questions (where the technical risk is)

These are the parts that are **unsolved** and could fail. They should carry the pitch.

| # | Research question | Why it's hard / unproven | Current evidence | Measurable Phase I target (proposal — Matthew to calibrate) |
|---|---|---|---|---|
| R1 | **Capability inference from heterogeneous evidence.** Can operations, typed inputs/outputs and preconditions be inferred automatically from help text, source, API traffic, binaries (via REA-style providers) and docs, and turned into a machine-checkable spec (CCS)? | LLM-only inference hallucinates operations; static analysis misses runtime semantics; evidence comes in many forms and is often incomplete. The whitepaper itself labels this an open problem (§20). | M1 slice: jq's `--help` is parsed into 28 options with provenance, **but the operations come from a hand-written adapter profile**, so inference is not yet automated. | Precision ≥ 0.9 and recall ≥ 0.7 for inferred operations against hand-labeled ground truth on a benchmark of ~20 open-source targets across ≥3 target types (CLI, REST/OpenAPI-less web API, desktop/library). |
| R2 | **Automated harness synthesis with differential validation.** Can executable harnesses be generated for inferred operations and *proven* against the real application, with a quantified chance that a "verified" label is wrong? | Generated tests can be tautological (they test the harness, not the app). Validation needs oracles: differential execution, metamorphic relations, observed state changes. CLI-Anything reports test counts but they're self-reported, and its human-in-the-loop generation is not a confidence measure. | M1: 15 hand-written validation cases against real jq; operations become `verified` only if all pass. No synthesis yet. | ≥ 70–80% of inferred operations get a harness that passes validation with no human edits; **false-verified rate < 2%**, measured by mutation testing (inject faults into harness or target, check validation catches them). |
| R3 | **Side-effect and permission-class inference.** Can CAPFORGE automatically classify each operation as read / write / execute / network / admin / destructive by observing it in a sandbox (filesystem, network and process tracing), rather than trusting declared metadata? | Side effects depend on inputs and state; tracing GUI and networked apps is noisy; misclassifying a destructive operation as read-only is a safety failure. MCP tool annotations are *hints* that servers declare themselves, not verified facts. | Not implemented. Permission classes are declared per operation in the M1 package. | Recall ≥ 95% for `write`/`destructive` operations on the benchmark (missing one is the costly error); false-positive rate reported. |
| R4 | **Protocol-independent enforcement.** Can a single execution path enforce policy, approvals and audit the same way regardless of protocol (MCP, CLI, SDK, REST), so security properties can't drift between bridges? | Each protocol has its own auth and session semantics; MCP itself changed substantially in 2026. Proving equivalence takes property-based or differential testing across bridges. | M1: MCP bridge plus hash-chained audit; ungranted tools are invisible to the client. Single bridge only. | Zero policy-bypass findings across ≥2 bridges under property-based/fuzz testing of N≥10k randomized invocation sequences; every invocation yields a verifiable audit record. |

**Defensibility (Q4) argument, stated honestly:** the durable asset would be (a) the validated-capability methodology with measured false-verified rates, (b) a growing corpus of evidence-linked, validated capability packages, and (c) the governance engine. All of it is **unproven today**. Because CAPFORGE is planned as open-core, explain what stays proprietary (e.g. hosted validation at scale, certified packages, enterprise policy engine) and why openness of the spec still leaves a moat.

---

## 3. Mapping to NSF Intellectual Merit

| Element NSF considers | CAPFORGE's case | Strength |
|---|---|---|
| Creative, original, potentially transformative concepts | Treats a capability as a *verified, evidence-linked, risk-classified* artifact, not a schema. Combines program analysis, LLM-assisted inference and differential validation into one measurable pipeline. | **Medium.** The parts exist separately (REA evidence records, CLI-Anything harness generation, MCP schemas, gateways like IBM ContextForge). The originality is in the integration plus *quantified* trust; that has to be shown with metrics. |
| Well-reasoned plan with mechanisms to assess success | R1–R4 have numeric targets and a benchmark. | **Can be strong** if the benchmark and labels are built early and published. |
| Qualified team | Unknown; see §6. | **Weak spot** until the team is described. |
| Adequate resources | M1 slice exists (repo with CI, 46 tests, jq end to end, MCP acceptance test). Sandbox and validation infrastructure would need cloud compute (see infrastructure-credits.md). | **Medium.** |

## 4. Mapping to NSF Broader Impacts

Defensible claims (avoid overclaiming adoption that doesn't exist):
- **Security of AI-agent tool use.** Least-privilege, auditable agent access to software directly addresses current concerns about agents acting with excessive permissions and about tool poisoning. This lines up with NSF's own topic language (see §5).
- **Lower integration cost for small software vendors and open-source maintainers,** who can't afford to hand-build integrations for every agent framework.
- **Open specification and benchmark.** Publishing the CCS draft and the capability-inference benchmark (if Matthew chooses) gives researchers a shared yardstick, a concrete public good.
- **U.S. competitiveness and economic security,** the solicitation's framing ("Developing Deep Technologies that Advance U.S. Competitiveness and Security").
- **Workforce.** Only if real (e.g. student interns, community contributors). Don't claim it otherwise.

Risk to address head-on: **dual use.** Reverse engineering plus automated operation of software can be misused. Present the authorization records, acceptable-use policy, defensive framing, and "analyse ≠ execute" separation as part of the research contribution.

## 5. Which NSF topic?

The topic list at https://seedfund.nsf.gov/what-we-fund/ (checked 2026-11-26) includes **Super Intelligence Applications (SA)**, **Super Intelligence Fundamentals (SF)**, **Cybersecurity and Authentication**, **Cloud and High-Performance Computing**, and **Other Topics**. A legacy "Artificial Intelligence" topic page still loads (https://seedfund.nsf.gov/topics/artificial-intelligence/) but is **not linked** from the current topic list, so it appears superseded by the SA/SF topics. Confirm with sbir@nsf.gov.

| Topic | Fit | Notes |
|---|---|---|
| **Super Intelligence Fundamentals (SF)** — Subtopic 5 "Security, Trust, Sovereignty" | **Content fit is excellent; eligibility fit is uncertain.** The subtopic explicitly lists "**Zero-Trust SI Agent Identity & Least-Privilege Architecture**: Treating SI agents like untrusted insiders — continuously verifying their identities and **sandboxing their execution environments**" and "Runtime Semantic Guardrails… unsafe downstream actions". | SF says it wants "fundamental advances… based on state-of-the-art **peer-reviewed research** undertaken by researchers who are highly qualified". Applications of known methods are transferred to SA. CAPFORGE has **no peer-reviewed research base** today. → Choose SF only if R1–R3 rest on novel methods Matthew can credibly defend. |
| **Super Intelligence Applications (SA)** | **Strong, lower-risk choice.** "deploy or utilize Super Intelligence tools… support of small businesses… Applications that in turn support the further development or application of SI techniques are also encouraged." | CAPFORGE is infrastructure that lets AI agents operate software, which matches "further deployment and application of tools". |
| **Cybersecurity and Authentication** — "Secure and Trusted Computing", "Secure Machine-to-Machine Communication" | **Good secondary fit**, if the pitch leads with R3/R4 (verified permissions, sandboxed execution, audit). | Emphasizes data/processing integrity; CAPFORGE's governance layer fits there. |
| Other Topics | Fallback | NSF says it "routinely moves Project Pitches… internally" and "does not reject… based on a non-ideal choice of topic". |

**Recommendation:** pick **SA**, mention the SF Subtopic 5 alignment in the text, and lead with R1–R3. Topic choice is low-stakes because NSF reroutes.

## 6. Weak spots NSF reviewers are likely to raise (address before submitting)

1. **"This is engineering, not research."** The M1 slice is product engineering (a jq harness, an MCP server, audit logging). The pitch must make clear Phase I funds **R1–R3 experiments**, not more connectors, a dashboard, or SDKs.
2. **Crowded, well-funded landscape.** Integration catalogs (Zapier MCP, Composio), MCP gateways (IBM ContextForge), and the two reference projects themselves (morluto/rea, HKUDS/CLI-Anything). You need a crisp answer to "why can't they add this?" The answer has to be *validated trust metrics* and *inference generality*, not features.
3. **Team depth.** Reviewers judge whether the PI can execute high-risk research in program analysis, sandboxing and ML. Gaps should be named, with a plan (advisors, a consultant within the 1/3 budget cap, or STTR with a university partner later).
4. **No market evidence yet.** NSF wants "evidence that your product or service could meet an important, unmet need". 10–20 customer-discovery interviews (agent-platform builders, security teams, ISVs) before the Pitch would materially strengthen it. NSF I-Corps is optional but "highly encouraged" in Phase I.
5. **Open-core vs defensibility tension.** See §2.
6. **Dual use and legal exposure of reverse engineering.** Keep the framing defensive and authorized-targets-only. This also matters for the OpenAI Cybersecurity Grant (which excludes offensive security).
7. **Dependence on young upstream projects** (REA and CLI-Anything repos created in 2026). Present them as optional providers behind interfaces, not foundations.
8. **AI-drafted text.** Reviewers and NSF policy expect authentic authorship (see eligibility-assessment.md §3.8).

## 7. Sources (opened 2026-11-26)
- https://seedfund.nsf.gov/apply/project-pitch-information/ (suitability assessment, pitch instructions)
- https://seedfund.nsf.gov/solicitation-merit-review/ (criteria)
- https://seedfund.nsf.gov/what-we-fund/ ; https://seedfund.nsf.gov/topics/super-intelligence-f/ ; https://seedfund.nsf.gov/topics/super-intelligence-a/ ; https://seedfund.nsf.gov/topics/cybersecurity-authentication/ ; https://seedfund.nsf.gov/topics/other-topics/ ; https://seedfund.nsf.gov/topics/artificial-intelligence/
- NSF 26-510 — https://www.nsf.gov/funding/opportunities/small-business-innovation-research-small-business-technology/nsf26-510/solicitation
- Internal: `whitepaper/CAPFORGE-whitepaper.md` (§§8–12, 20), `research/REA-verification-and-audit.md`, `research/CLI-Anything-audit.md`, `capforge/README.md` (M1 slice status, commit bb7aa99)

# NSF SBIR Phase I — Project Pitch (PRELIMINARY)

> ## ⚠️ DRAFT — NOT FOR SUBMISSION
> Prepared 2026-11-26 as a starting point **for Matthew to rewrite**. Submitting a Project Pitch is an external action that needs Matthew's explicit approval. Nothing has been submitted.

## Read this first: authorship, accuracy, and AI use

- **This draft was generated with AI assistance.** NSF *encourages* proposers to disclose generative-AI use in the project description and holds proposers "responsible for the accuracy and authenticity" of submissions (NSF GAI notice, Dec 14, 2023: https://www.nsf.gov/policies/ai/merit-review). Since Dec 8, 2025, NSF's research-misconduct definition explicitly covers fabrication, falsification or plagiarism "through the use or assistance of… artificial intelligence (AI)-based tools" (https://www.nsf.gov/policies/document/pappg24-1-supplement-1, item 16).
- **Matthew should rewrite this in his own voice**, keep only claims he can personally stand behind, and decide how to disclose AI assistance, including in the full proposal's project description if invited.
- **The prototype itself was built largely by AI coding agents** working for MetaMatrix Labs. Describe the team's role and the tooling accurately; don't imply human authorship or expertise that doesn't exist.
- **The numeric targets (precision 0.90, recall 0.70, false-verified rate <2%, 95% recall, 10,000 sequences) are proposals** chosen to show NSF the expected *form* of quantitative objectives. Matthew must set targets he believes are ambitious but defensible, ideally after a small pilot on 3–5 applications.
- **Bracketed `[MATTHEW: …]` fields must be filled with facts.** Nothing about the company or team has been assumed.
- **Don't paste confidential details into public AI tools** when revising (NSF's notice warns that GAI uploads may enter the public domain).
- Format and limits were verified 2026-11-26 at https://seedfund.nsf.gov/project-pitch/ and https://seedfund.nsf.gov/apply/project-pitch-information/. The Pitch is entered in an online form with company information plus these four fields. Character counts below include spaces and are for the text inside each fenced block.
- **Suggested topic:** Super Intelligence Applications (SA); see merit-alignment.md §5. NSF reroutes pitches between topics as needed.

---

## 1. The Technology Innovation (limit 3,500 characters — draft is 2,599)

```text
AI agents can act only through software interfaces someone has built and maintained by hand: an MCP server, plugin or API wrapper per application, per agent framework. Most software has none, and existing wrappers typically state what a tool accepts but not whether it really works, what it changes, or how risky it is. Agents are therefore given access that is unverified and often excessive.

We propose to research a method that automatically turns evidence about an existing application into verified, risk-classified capabilities an agent can safely use. The innovation has four coupled parts:
(1) Capability inference: combining program-analysis evidence (help text, source, API traffic, binary analysis through open providers) with model-assisted synthesis to infer operations, typed inputs/outputs and preconditions, recorded in a machine-checkable Capability Specification in which every field links to its evidence.
(2) Harness synthesis with differential validation: generating executable adapters and testing them against the real application in a sandbox. An operation is exposed only when validation passes, and the probability that a "verified" label is wrong is measured, not assumed.
(3) Observed side-effect classification: tracing file, network and process activity during validation to assign permission classes (read, write, network, destructive) from behavior, not from developer-declared hints.
(4) Protocol-independent governance: one execution engine enforcing least-privilege policy, approvals and tamper-evident audit for every interface (MCP, CLI, SDK), so security cannot drift between protocols.

Origins: MetaMatrix Labs built a working prototype (open-source repository, CI, automated tests) that takes one open-source tool (jq) end to end: intake, evidence capture, a capability package, 15 validation cases against the real binary, a native MCP server, and a hash-chained audit log, with an external MCP client discovering and invoking a granted operation. The prototype relies on a hand-written adapter profile. Whether inference, validation and side-effect classification can be automated and generalized with quantified error rates is unproven, and that is the R&D NSF would fund.

Why this differs: integration catalogs and MCP gateways route calls to hand-built connectors; recent open projects generate CLIs or expose reverse-engineering tools to agents, but do not measure whether generated operations are correct or classify their side effects from observed behavior. Producing quantified trust in automatically derived capabilities is the unsolved problem.
```

## 2. The Technical Objectives and Challenges (limit 3,500 characters — draft is 2,733)

```text
Phase I will test feasibility on a new benchmark of about 20 open-source applications across three target types (command-line tools, web services without formal API specs, and desktop or library targets), each with hand-labeled ground-truth operations and side effects.

Objective 1 - Capability inference. Challenge: models hallucinate operations; static evidence misses runtime behavior. Approach: evidence-constrained synthesis in which every proposed operation must cite supporting evidence, plus cross-checking between independent evidence sources. Target: precision of at least 0.90 and recall of at least 0.70 against ground truth.

Objective 2 - Harness synthesis and validation. Challenge: generated tests can be tautological, checking the harness rather than the application. Approach: differential and metamorphic oracles, observed state changes, and mutation testing that injects faults into harnesses and targets to estimate how often validation misses errors. Target: at least 70% of correctly inferred operations receive a passing harness without human edits, with a measured false-verified rate below 2%.

Objective 3 - Side-effect and permission classification. Challenge: effects depend on inputs and state, and tracing is noisy; labeling a destructive operation read-only is a safety failure. Approach: sandboxed execution with filesystem, network and process tracing across varied inputs, mapped to permission classes, with conservative escalation under uncertainty. Target: at least 95% recall for write and destructive operations, with false positives reported.

Objective 4 - Protocol-independent enforcement. Challenge: policy and audit can diverge across interfaces. Approach: route every bridge through one engine and test equivalence with property-based testing over at least 10,000 randomized invocation sequences. Target: zero policy bypasses; every invocation yields a verifiable audit record.

Why this is R&D, not engineering: each objective can fail. Inference may not reach useful precision outside well-documented tools; validation oracles may not generalize; tracing may not separate side effects reliably. Phase I measures these limits, and negative results define where the method applies. Known risks: sandbox escape from untrusted targets (mitigated with isolated, disposable environments and no host credentials), legal limits on analysis (only open-source or explicitly authorized targets), and fast-changing agent protocols (protocol-independent core).

Commercial relevance: if the error rates hold, software vendors and enterprises could expose applications to agents with measured confidence and least-privilege controls, without building and maintaining a connector per agent framework.
```

## 3. The Market Opportunity (limit 1,750 characters — draft is 1,567)

```text
Near-term customers: (1) teams building AI-agent products who need their agents to operate third-party or internal software that has no agent interface; (2) enterprise security and platform teams who must approve which software actions agents may take and need least-privilege controls and audit evidence; (3) software vendors and open-source maintainers who want their applications usable by agents without maintaining separate integrations for each agent framework.

Pain points: hand-building and maintaining integrations per application and per protocol is slow and costly; published tool descriptions are unverified; agent permissions are coarse, so security teams either block agent access or accept unmeasured risk.

Competition: integration catalogs and MCP gateways provide routing, authentication and policy for connectors that someone must still write by hand; open projects generate command-line wrappers or expose reverse-engineering tools to agents. None, to our knowledge, measures correctness of automatically derived capabilities or classifies side effects from observed behavior. Our planned differentiation is quantified trust: validated capability packages with evidence, measured error rates and enforced permissions.

Business model (to be validated): open-core. An open specification and local tooling drive adoption, while revenue comes from hosted validation at scale, certified capability packages, and an enterprise governance engine (policy, approvals, audit). Phase I will include customer-discovery interviews to test willingness to pay.
```

## 4. The Company and Team (limit 1,750 characters — draft is 1,164)

```text
MetaMatrix Labs LLC is a U.S. small business [MATTHEW: state of formation, year founded, location, number of employees, current products and revenue status, and how CAPFORGE relates to other MetaMatrix work].

Principal Investigator: [MATTHEW: name, role, relevant background in software engineering, security, program analysis or AI systems, prior projects or publications, and confirmation that the PI will be primarily employed by the company at award].

Current status: the company has built a working CAPFORGE prototype (repository with continuous integration and automated tests, including an end-to-end acceptance test in which an external MCP client discovers and invokes a validated operation of a real open-source tool), an architecture specification, a threat model and a technical whitepaper.

Team gaps and plan: [MATTHEW: be specific and truthful, e.g. advisors or consultants in program analysis or software testing research; security review of the sandbox; customer-discovery support; whether NSF I-Corps participation is planned].

Commitment: [MATTHEW: describe commitment to commercializing CAPFORGE and building the company, in your own words].
```

---

## Self-check against NSF's suitability questions (answer honestly before submitting)

| NSF question | Draft's answer | Honest confidence |
|---|---|---|
| Breakthrough technical innovation? | Quantified-trust pipeline: evidence-linked inference, validated harnesses, observed side-effect classes, protocol-independent enforcement | Medium. The parts exist separately; originality lies in the integration plus measurement. |
| Risky, unproven R&D with quantitative objectives? | Objectives 1–4 with numeric targets | Medium–High, if the benchmark is real and targets are calibrated |
| Big impact? | Safer, cheaper agent access to existing software | Medium (plausible, not demonstrated) |
| Technological defensibility? | Validation methodology, validated-package corpus, governance engine | **Low–Medium today.** Strengthen before submitting. |
| Commercial potential? | Open-core; hosted validation, certified packages, enterprise governance | Medium. **Needs customer-discovery evidence.** |
| Qualified, dedicated team? | `[MATTHEW]` | **Unknown.** Decisive for reviewers. |

## Before submitting (checklist)
- [ ] Matthew answers the eligibility questions in `eligibility-assessment.md` §4 (ownership, PI employment, affiliates).
- [ ] Rewrite all four sections in Matthew's own words; fill every `[MATTHEW]` field; recheck character counts.
- [ ] Run a small pilot (3–5 apps) so the numeric targets are grounded.
- [ ] Complete 10+ customer-discovery conversations and add one or two concrete findings to Section 3.
- [ ] Take NSF's suitability self-assessment on the project-pitch-information page.
- [ ] **Matthew explicitly approves submission.** (Submitting doesn't require SAM/Research.gov, but you need an account on the NSF Seed Fund site.)

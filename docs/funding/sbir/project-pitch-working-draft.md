# NSF SBIR Phase I — Project Pitch working draft

> ## DRAFT — NOT FOR SUBMISSION
>
> Prepared 2026-12-02 (America/Chicago) for Matthew to rewrite in his own words. This is a cleaner working text, not a submission. Submitting a Project Pitch is an external action that needs Matthew's explicit approval. Nothing has been submitted or registered.

## How to use this file

- **Rewrite every section in your voice** before it goes anywhere near NSF. Keep only claims you can stand behind.
- This draft was prepared with AI assistance. NSF encourages proposers to disclose generative-AI use and holds you responsible for accuracy and authenticity ([NSF GAI notice, Dec 14, 2023](https://www.nsf.gov/policies/ai/merit-review)). Since Dec 8, 2025, NSF's research-misconduct definition covers fabrication, falsification, or plagiarism through AI-based tools ([PAPPG 24-1 Supplement 1](https://www.nsf.gov/policies/document/pappg24-1-supplement-1)). Decide how you will disclose AI assistance. Do not paste confidential text into public AI tools while revising.
- The prototype itself was built largely with AI coding agents working for MetaMatrix Labs. Describe that accurately. Do not imply expertise or authorship that is not yours.
- **Numeric targets are proposals for you to set**, marked in the text. They show NSF the *form* of a quantitative plan; they are not measurements you have already achieved.
- Character counts below include spaces and line breaks, and apply only to the text inside each `text` block — the part you would paste into NSF's form. Limits were verified 2026-11-26 at [seedfund.nsf.gov/project-pitch](https://seedfund.nsf.gov/project-pitch/) and [project-pitch-information](https://seedfund.nsf.gov/apply/project-pitch-information/): Technology Innovation ≤3,500; Technical Objectives and Challenges ≤3,500; Market Opportunity ≤1,750; Company and Team ≤1,750.
- After you edit, recount (for example, paste into a character counter, or run `wc -m` on the paste block). Stay under the limit; NSF's form will reject or truncate over-limit text.
- The earlier preliminary draft remains at `project-pitch-draft.md`. Use this file as the working version.

## Character counts (this draft)

| Section | Limit | This draft | Remaining |
|---|---:|---:|---:|
| 1. The Technology Innovation | 3,500 | 3,354 | 146 |
| 2. The Technical Objectives and Challenges | 3,500 | 3,376 | 124 |
| 3. The Market Opportunity | 1,750 | 1,635 | 115 |
| 4. The Company and Team | 1,750 | 1,420 | 330 |

## 1. The Technology Innovation

**Limit:** 3,500 characters. **This draft:** 3,354 characters (146 remaining).

**Rewrite in your voice:** Keep the split between what already exists (the jq slice) and what Phase I would prove. Do not claim that inference, harness generation, or side-effect classification is already automatic. If you name competing projects, name only ones you have actually reviewed. After rewriting, recount characters (spaces and line breaks count).

```text
AI agents can use a piece of software only if someone has already written a custom interface for it — an MCP server, plugin, or API wrapper, usually one per application and per agent framework. Most software has no such interface. The wrappers that do exist typically describe a tool's inputs and outputs, but they do not prove that the tool works against the real application, or say what the tool changes on the system. Agents are therefore given access that is unverified and often broader than it needs to be.

We propose to research a method that turns evidence about an existing application into verified, risk-classified capabilities that an agent can use safely. The method has four parts that depend on one another:

(1) Capability inference. Combine evidence from the application itself (for example help text, source, API traffic, or analysis from open tools) with model-assisted synthesis to propose operations, typed inputs and outputs, and preconditions. Record them in a machine-checkable Capability Specification in which every field points back to its evidence.

(2) Harness synthesis and validation. Generate an executable adapter for each proposed operation and test it against the real application in a sandbox. Expose an operation only after validation passes, and measure how often a "verified" label is wrong, rather than assuming it is correct.

(3) Observed side-effect classification. During validation, trace file, network, and process activity, and assign permission classes (read, write, network, destructive) from what the application actually does, not from labels a developer declared.

(4) Protocol-independent governance. Run every interface (MCP, command line, or SDK) through one execution engine that enforces least-privilege policy, approvals, and a tamper-evident audit log, so security rules cannot drift from one interface to another.

What already exists: MetaMatrix Labs has built a working prototype with continuous integration and automated tests. For one open-source tool, jq, the system takes the real binary from intake through inspection, a capability map, a packaged Capability Specification, 15 validation cases run against the real program, a native MCP server, and a hash-chained audit record. A separate MCP client can discover the granted operations and invoke one of them; ungranted operations are not visible. This slice demonstrates the intended pipeline on real application behavior.

What is not yet proven — and what Phase I would fund — is whether steps (1) through (3) can be automated and generalized beyond a single, well-documented tool, with measured error rates. In the jq prototype, the adapter profile is still hand-written. Permission classes are declared, not inferred from observed side effects. Only one protocol bridge (MCP) has been demonstrated. Automation, generality, and quantified trust are the research, not more connectors or a user interface.

This differs from integration catalogs and MCP gateways, which route calls to connectors someone still has to write by hand, and from open projects that generate command-line wrappers or expose reverse-engineering tools to agents. Those systems do not, to our knowledge, measure whether automatically derived operations are correct, or classify side effects from observed behavior. That measured trust is the unsolved problem.
```

## 2. The Technical Objectives and Challenges

**Limit:** 3,500 characters. **This draft:** 3,376 characters (124 remaining).

**Rewrite in your voice:** The italicized or bracketed targets below are **proposals, not commitments**. Set numbers you can defend, ideally after trying the idea on 3–5 applications besides jq. You may drop or merge an objective if you cannot resource it in Phase I (6–18 months, up to $305,000).

```text
Phase I will test whether the method is feasible on a new benchmark of open-source applications across three target types: command-line tools, web services that lack a formal API specification, and desktop or library targets. Each application will have hand-labeled ground-truth operations and side effects. [PROPOSED: about 20 applications. Matthew should set the count after a small pilot.]

Objective 1 — Capability inference. Challenge: language models invent operations that are not really there, and static evidence often misses runtime behavior. Approach: require every proposed operation to cite supporting evidence, and cross-check independent evidence sources. Proposed target (set by Matthew): precision of at least 0.90 and recall of at least 0.70 against ground truth. These numbers are placeholders until a pilot shows what is ambitious but realistic.

Objective 2 — Harness synthesis and validation. Challenge: generated tests can check the harness instead of the application, so a "verified" label can be misleading. Approach: use oracles based on differential or metamorphic behavior and observed state changes, plus mutation testing (injecting faults) to estimate how often validation misses an error. Proposed target (set by Matthew): at least 70% of correctly inferred operations get a passing harness with no human edits, and the measured false-verified rate stays below 2%.

Objective 3 — Side-effect and permission classification. Challenge: effects depend on inputs and state; traces are noisy; calling a destructive operation "read-only" is a safety failure. Approach: run the operation in a sandbox with file, network, and process tracing across varied inputs; map observed behavior to permission classes; escalate conservatively when uncertain. Proposed target (set by Matthew): at least 95% recall for write and destructive operations, with the false-positive rate reported.

Objective 4 — Protocol-independent enforcement. Challenge: policy and audit can silently differ across interfaces. Approach: send every bridge through one engine and test equivalence with property-based testing. Proposed target (set by Matthew): zero policy bypasses over a large set of randomized invocation sequences (for example 10,000); every invocation produces a verifiable audit record. The jq prototype already produces a hash-chained audit record on MCP calls; Phase I would show that the same rules hold if a second interface is added.

Why this is research, not product engineering: each objective can fail. Inference may not reach useful precision outside well-documented tools. Validation oracles may not generalize. Tracing may not separate side effects reliably. Phase I is meant to measure those limits. Negative results would still be useful: they would define where the method applies and where it does not. Known risks include sandbox escape from untrusted targets (mitigated by isolated, disposable environments and no host credentials), legal limits on analysis (only open-source or explicitly authorized targets), and rapid change in agent protocols (addressed by keeping the core independent of any one protocol).

If the measured error rates hold, vendors and enterprises could expose existing applications to agents with quantified confidence and least-privilege controls, without writing and maintaining a new connector for every agent framework.
```

## 3. The Market Opportunity

**Limit:** 1,750 characters. **This draft:** 1,635 characters (115 remaining).

**Rewrite in your voice:** This is the weakest section until you can cite real conversations with potential customers. Even five specific interviews (who they are, what they said hurts, whether they would pay) would materially strengthen it. Do not invent logos, revenue, or market-size figures.

```text
Near-term customers: (1) teams building AI-agent products that need their agents to operate third-party or internal software with no agent interface; (2) enterprise security and platform teams that must approve which actions an agent may take, and that need least-privilege controls and audit evidence; (3) software vendors and open-source maintainers who want their applications usable by agents without a separate integration for each framework.

The pain is practical. Writing and maintaining a custom integration for every application and protocol is slow and expensive. Published tool descriptions are usually unverified. Agent permissions are often coarse, so security teams either block agent access or accept risk they cannot measure.

Competition includes integration catalogs and MCP gateways, which route and govern connectors that someone must still write by hand, and open projects that generate command-line wrappers or expose reverse-engineering tools to agents. To our knowledge, none of these measures the correctness of automatically derived capabilities, or classifies side effects from observed behavior. Our planned difference is quantified trust: validated packages that carry evidence, measured error rates, and enforced permissions.

The intended business model, still to be validated, is open-core: an open specification and local tooling to drive adoption, with revenue from hosted validation, certified packages, and an enterprise governance engine (policy, approvals, and audit). We have not yet completed customer-discovery interviews or measured willingness to pay. Phase I would include those interviews.
```

## 4. The Company and Team

**Limit:** 1,750 characters. **This draft:** 1,420 characters (330 remaining).

**Rewrite in your voice:** Verified company facts are already filled in. Replace every `[MATTHEW: …]` slot with your own words, then delete the brackets. This is a solo-founder pitch; reviewers will judge *your* background carefully, so be specific and do not overstate. After you fill the slots, recount: you must stay at or under 1,750 characters. The placeholder notes themselves use some of that budget, so you will need to trim as you write.

```text
MetaMatrix Labs LLC is a for-profit LLC formed in Louisiana. Matthew Marinelli is the sole (100%) owner and Principal Investigator, a U.S. citizen, and works 40 or more hours a week at the company — his only job. He will remain primarily employed by MetaMatrix Labs at award and for the duration of the award. The company has no outside investors and no affiliate companies. [MATTHEW: year founded; revenue or "pre-revenue"; how CAPFORGE relates to other MetaMatrix work.]

PI background: [MATTHEW: relevant experience in software, security, program analysis, or AI; prior products or projects; why you can lead this R&D. Be factual. Do not overstate.]

Current status: a working CAPFORGE prototype with CI and automated tests, including an end-to-end test in which an external MCP client discovers and invokes a validated operation of the real open-source tool jq. The repository includes an architecture specification, a threat model, and a technical whitepaper. The jq slice uses a hand-written adapter profile. Automating inference, validation, and side-effect classification is the proposed Phase I research, not a completed result.

Team: a solo-founder company today. [MATTHEW: advisors or consultants you would add, and whether you plan NSF I-Corps. Name people only if they have agreed.]

Commitment: [MATTHEW: why you will commercialize CAPFORGE and stay with the company through the award, in your own words.]
```

---

## How to submit the Project Pitch (one page)

Do this only after you have rewritten the four sections and decided to submit. Submitting is an external action; it still needs your explicit go-ahead if someone else would click the button for you. Nothing has been submitted.

**What you need (Pitch only).** You do **not** need SAM.gov, a UEI, Research.gov, or the SBA Company Registry to submit a Pitch. You do need: a rewritten pitch you stand behind; basic company information (legal name, Louisiana location, your name as PI); and an account on NSF's Seed Fund site. Have a physical business address ready for later SAM.gov registration, even if the Pitch form asks for less.

**Suggested topic:** Super Intelligence Applications (SA), at [seedfund.nsf.gov/topics/super-intelligence-a](https://seedfund.nsf.gov/topics/super-intelligence-a/). The research also overlaps Cybersecurity and Authentication and, in subject matter, Super Intelligence Fundamentals subtopic 5 (agent least-privilege and sandboxing), but SF expects a peer-reviewed research base you do not yet have. NSF says it routinely moves pitches to the best-fit topic, and does not reject on a non-ideal topic choice. Confirm on the form if the list has changed.

**Steps**

1. Optional but useful: take NSF's Project Pitch suitability self-assessment on [the Project Pitch information page](https://seedfund.nsf.gov/apply/project-pitch-information/). A "No" on any of the six questions is a warning that the project may not fit.
2. Create or sign in to an account via [https://seedfund.nsf.gov/project-pitch/](https://seedfund.nsf.gov/project-pitch/) ("Create an account to submit your Project Pitch").
3. Enter company information exactly as it should appear later in SAM.gov and Research.gov (legal name: MetaMatrix Labs LLC).
4. Choose the topic (recommended: Super Intelligence Applications).
5. Paste your rewritten text into the four fields and confirm each character count is under the limit.
6. Review once more for claims you cannot defend, then submit.
7. NSF typically responds in about **1–2 months**. If invited, the invitation is valid for the **next two** full-proposal deadlines. From a late-December or early-January submission, that would be **March 4, 2027** and **July 7, 2027**, both 5 p.m. in your local time (America/Chicago). Decision on a full proposal takes about six months after you submit it.

**Limits to respect.** Only one Pitch may be under review at a time. A company may submit at most **two** Pitches in any 12-month period, and at most **three** Pitches for the same project or technology ever. Do not submit a second Pitch while this one is pending.

**After you submit (if invited).** Start the free SAM.gov financial-assistance registration early (a D-U-N-S number is not a UEI; allow up to three weeks, plus backlog). Then register in Research.gov and the SBA Company Registry. Complete NSF research-security training before the full proposal. Louisiana APEX can help with SAM/UEI at no charge; LTTO can advise on the Pitch and on a possible Phase 0 grant (up to $3,000). Those later steps also need your approval before anyone contacts an agency or applies. See `gaps-and-actions.md`.

**Contacts and official pages.** Pitch: https://seedfund.nsf.gov/project-pitch/ · Instructions: https://seedfund.nsf.gov/apply/project-pitch-information/ · Solicitation NSF 26-510 · Questions: sbir@nsf.gov.

## Three spots to strengthen before you submit

1. **Your background (Section 4).** Reviewers score the team's qualifications. The company facts are in place; the PI narrative is still a blank. Write a concrete account of what you have built and learned that makes you able to lead this research, and name any advisor or consultant only if they have agreed.
2. **Customer evidence (Section 3).** The market case is reasoned but untested. There are no interviews, letters, or usage data yet. A handful of specific conversations with agent-platform builders, security teams, or ISVs is the highest-leverage improvement.
3. **Defensible Phase I targets (Section 2).** The numeric goals are placeholders, and the only working demonstration is jq with a hand-written adapter. A short pilot on a few additional applications would let you set targets you can defend and would show reviewers that the technical risk is real but tractable.


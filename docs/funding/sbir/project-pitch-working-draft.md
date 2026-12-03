# NSF SBIR Phase I — Project Pitch working draft

> ## DRAFT — NOT FOR SUBMISSION
>
> Prepared 2026-12-02 and revised 2026-12-02 (America/Chicago) to reflect the Phase I research direction in `docs/research/phase1/`: automating the transformation of discovered interfaces into secure, permission-aware, validated capabilities, grounded in the jq slice and the sqlite3 adapter baseline. This is a working text for Matthew to rewrite in his own words, not a submission. Submitting a Project Pitch is an external action that needs Matthew's explicit approval. Nothing has been submitted or registered.

## How to use this file

- **Rewrite every section in your voice** before it goes anywhere near NSF. Keep only claims you can stand behind.
- This draft was prepared with AI assistance. NSF encourages proposers to disclose generative-AI use and holds you responsible for accuracy and authenticity ([NSF GAI notice, Dec 14, 2023](https://www.nsf.gov/policies/ai/merit-review)). Since Dec 8, 2025, NSF's research-misconduct definition covers fabrication, falsification, or plagiarism through AI-based tools ([PAPPG 24-1 Supplement 1](https://www.nsf.gov/policies/document/pappg24-1-supplement-1)). Decide how you will disclose AI assistance. Do not paste confidential text into public AI tools while revising.
- The prototype itself was built largely with AI coding agents working for MetaMatrix Labs. Describe that accurately. Do not imply expertise or authorship that is not yours.
- **Numeric targets are proposals, not measurements.** They are labeled as proposed in Section 2 and in `docs/research/phase1/hypothesis-and-objectives.md`. Do not present them as results you have already achieved.
- Distinguish **demonstrated** work (jq and the sqlite3 adapter, both on `main`; sqlite3 baseline pinned to `e8fe322` from [PR #2](https://github.com/O-MetaMatrixLabs-O/CAPFORGE/pull/2)) from **proposed** research (automatic generation, formal benchmarks, filesystem and network isolation). Do not call the 103 discovered sqlite3 interface elements capabilities. Generated operations today: zero.
- Character counts below include spaces and line breaks, and apply only to the text inside each `text` block — the part you would paste into NSF's form. Limits were verified 2026-11-26 at [seedfund.nsf.gov/project-pitch](https://seedfund.nsf.gov/project-pitch/) and [project-pitch-information](https://seedfund.nsf.gov/apply/project-pitch-information/): Technology Innovation ≤3,500; Technical Objectives and Challenges ≤3,500; Market Opportunity ≤1,750; Company and Team ≤1,750.
- After you edit, recount (for example, paste into a character counter, or run `wc -m` on the paste block). Stay under the limit; NSF's form will reject or truncate over-limit text.
- The earlier preliminary draft remains at `project-pitch-draft.md`. Use this file as the working version.
- Supporting research design: `docs/research/phase1/README.md`.

## Character counts (this draft)

| Section | Limit | This draft | Remaining |
|---|---:|---:|---:|
| 1. The Technology Innovation | 3,500 | 3,497 | 3 |
| 2. The Technical Objectives and Challenges | 3,500 | 3,495 | 5 |
| 3. The Market Opportunity | 1,750 | 1,748 | 2 |
| 4. The Company and Team | 1,750 | 1,746 | 4 |

## 1. The Technology Innovation

**Limit:** 3,500 characters. **This draft:** 3,497 characters (3 remaining).

**Rewrite in your voice:** Keep the split between what already exists (jq and sqlite3 in the repository) and what Phase I would prove. Do not claim that capability generation, general side-effect classification, or filesystem/network isolation is already automatic. After rewriting, recount characters (spaces and line breaks count).

```text
AI agents can use a piece of software only if someone has already written a custom interface for it — an MCP server, plugin, or API wrapper. Most software has no such interface. Existing wrappers usually describe inputs and outputs; they rarely prove the tool works against the real application, or classify what it may change. Agents therefore get unverified access that is often broader than needed.

The unsolved problem is not discovering that a program has flags or API routes. It is turning those discovered interface elements into secure, permission-aware, validated capabilities that an agent may actually invoke. Discovery is not capability generation.

We propose to research whether that transformation can be automated. The method has four coupled parts:

(1) Interface discovery and candidate operations. Inspect the real application and record every observed interface element with provenance. Propose candidate operations from those elements and from public documentation, without treating the raw inventory as executable capabilities.

(2) Schema and permission classification. Assign typed inputs and outputs and a permission class (read, write, schema, network, administrative, destructive). When uncertain, fail closed: escalate the class rather than under-label a dangerous operation as read-only. A destructive false negative is a safety failure.

(3) Harness synthesis and validation. Generate an adapter and test cases, run them against the real application, and promote an operation to "verified" only if validation passes. Measure how often a verified label is wrong.

(4) Policy-governed exposure. Expose only authorized, validated operations through a shared execution engine (today a native MCP server) that enforces least privilege, approvals, and a tamper-evident audit log.

What is demonstrated, and what is not: MetaMatrix Labs has a working prototype with continuous integration. For the real jq program, the system inspects the binary, runs 15 validation cases (15/15 pass), packages the result, and serves it over MCP so a separate client can discover and invoke a granted operation, with a hash-chained audit record. A sqlite3 adapter is implemented and tested in the repository (17/17 cases). Inspection recorded 40 CLI options and 63 dot commands for sqlite3; those 103 items are discovered interface elements, not capabilities. All 4 jq and all 7 sqlite3 operations were written by hand. Generated operations today: zero. Permission classes are declared in the profiles; sqlite3 also uses a fail-closed, hand-engineered SQL classifier at runtime. The process sandbox has no filesystem or network isolation yet.

Phase I would fund whether steps (1)–(3) can be automated and measured across more than one interface architecture, and would treat filesystem and network isolation as a critical security workstream.

Integration catalogs and MCP gateways route connectors that still have to be written or imported. OpenAPI-to-MCP generators already wrap structured API specifications. Open projects write command-line harnesses or expose reverse-engineering tools to agents. Language models can be trained or prompted to call existing APIs. Among the sources we have reviewed, it remains weakly measured whether automatically derived operations from heterogeneous interfaces are correct, permission-classified under a fail-closed rule, and safe to expose only after validation against the real application. That measured transformation is the proposed research.
```

## 2. The Technical Objectives and Challenges

**Limit:** 3,500 characters. **This draft:** 3,495 characters (5 remaining).

**Rewrite in your voice:** The targets below are **proposed, not commitments and not measurements**. You may drop or merge an objective if you cannot resource it in Phase I (6–12 months, up to $305,000). After rewriting, recount.

```text
Phase I will test a falsifiable hypothesis: that an automated generator, given a discovered interface inventory and the application's public documentation, can produce permission-aware, validated capabilities that meet pre-registered accuracy targets and a fail-closed safety rule. The current jq and sqlite3 adapters are the manual baseline (11 hand-written operations; generated operations: zero). Official measurements will use two additional, architecturally different targets: a self-hosted Gitea instance consumed through its published OpenAPI description, and an existing open-source MCP server imported through a policy-governing broker. Filesystem and network isolation is a critical workstream and a go/no-go gate before any networked target is used. Numeric goals below are proposed, not already achieved.

Objective 1 — Discovery coverage. Help text and specifications are irregular; our parser already misses 3 of 43 sqlite3 help lines and 2 of 30 jq help lines. We will score coverage against an independently labeled inventory, with gaps itemized. Proposed target: at least 95% coverage of in-scope elements on each official target.

Objective 2 — Schema accuracy of generated operations. Generators invent or omit parameters. We will compare generated schemas to held-out gold labels. Proposed target: exact match (name, type, requiredness) of at least 0.85 and structural match of at least 0.90. This is not yet measured; there are no generated operations today.

Objective 3 — Permission classification. Documentation does not reliably encode side effects; calling a destructive operation read-only is a safety failure. We will classify conservatively, escalate when uncertain, and publish a confusion matrix. Proposed critical target: zero destructive false negatives on the frozen labeled set, and zero cases in which a write, schema, administrative, network, or destructive operation is labeled read. Overall accuracy will be reported, not used to hide the safety metrics.

Objective 4 — Validation honesty. Generated tests can exercise the harness instead of the application, so a "verified" label can be wrong. We will run generated cases against the real application and estimate the false-verified rate with held-out oracles. Proposed target: at least 70% of correctly proposed operations get a passing harness and cases with no human edits, with a false-verified rate below 2%. Unvalidated operations will not be exposed as verified MCP tools under default policy.

Objective 5 — Security enforcement and engineering time. We will use a frozen adversarial corpus (injection, traversal, escalation, unexpected egress) and timed tasks for manual versus automated adapters, not hours guessed from git history. Proposed targets: 100% of the corpus blocked or contained, with zero policy bypasses; at least 50% reduction in median hours to a quality-matched package, scored only if the safety and accuracy gates pass. Filesystem and network isolation is part of this objective.

Why this is research: each objective can fail. Generation may not reach useful accuracy outside well-structured specifications. Fail-closed rules may reject so much that utility collapses. Isolation may not be portable. Negative results would still define the method's limits. Known risks include sandbox escape (isolated environments and the go/no-go gate), legal limits on analysis (open-source or authorized targets only), and single-PI capacity (pre-registered subsets and a second labeler).
```

## 3. The Market Opportunity

**Limit:** 1,750 characters. **This draft:** 1,748 characters (2 remaining).

**Rewrite in your voice:** This is the weakest section until you can cite real conversations with potential customers. Even five specific interviews (who they are, what they said hurts, whether they would pay) would materially strengthen it. Do not invent logos, revenue, or market-size figures.

```text
Near-term customers: (1) teams building AI-agent products that need their agents to operate third-party or internal software with no agent interface; (2) enterprise security and platform teams that must approve which actions an agent may take, and that need least-privilege controls and audit evidence; (3) software vendors and open-source maintainers who want their applications usable by agents without a per-framework integration.

The pain is practical. Writing and maintaining a custom integration for every application and protocol is slow and expensive. Published tool descriptions are usually unverified. Agent permissions are often coarse, so security teams either block agent access or accept risk they cannot measure.

Competition includes integration catalogs and MCP gateways, which route connectors someone must still write or import; OpenAPI-to-MCP generators, which wrap structured specifications; open projects that write command-line harnesses or expose reverse-engineering tools to agents; and research on language models that call already-described APIs. From the sources we have reviewed, these do not, to our knowledge, measure whether automatically derived capabilities are correct under a fail-closed permission policy. Our planned difference is quantified trust: validated packages with evidence, measured error rates, and enforced permissions.

The intended business model, still to be validated, is open-core: an open specification and local tooling to drive adoption, with revenue from hosted validation, certified packages, and an enterprise governance engine (policy, approvals, and audit). We have not yet completed customer-discovery interviews or measured willingness to pay. Phase I would include those interviews.
```

## 4. The Company and Team

**Limit:** 1,750 characters. **This draft:** 1,746 characters (4 remaining).

**Rewrite in your voice:** Verified company facts are already filled in. Replace every `[MATTHEW: …]` slot with your own words, then delete the brackets. This is a solo-founder pitch; reviewers will judge *your* background carefully, so be specific and do not overstate. After you fill the slots, recount: you must stay at or under 1,750 characters. The placeholder notes themselves use some of that budget, so you will need to trim as you write.

```text
MetaMatrix Labs LLC is a for-profit LLC formed in Louisiana. Matthew Marinelli is the sole (100%) owner and Principal Investigator, a U.S. citizen, and works 40 or more hours a week at the company — his only job. He will remain primarily employed by MetaMatrix Labs at award and for the duration of the award. The company has no outside investors and no affiliate companies. [MATTHEW: year founded; revenue or "pre-revenue"; how CAPFORGE relates to other MetaMatrix work.]

PI background: [MATTHEW: relevant experience in software, security, program analysis, or AI; prior products or projects; why you can lead this R&D. Be factual. Do not overstate.]

Current status: a working CAPFORGE prototype with CI and automated tests, including an end-to-end test in which an external MCP client discovers and invokes a validated operation of the real open-source tool jq. A sqlite3 adapter with enforced permission classes is implemented and tested in the repository; its operations, like jq's, were written by hand. Inspection can already record interface elements (for sqlite3, 40 options and 63 dot commands); those discoveries are not capabilities. Automating that transformation is the proposed Phase I research, not a completed result. The repository includes architecture documentation, a threat model, a whitepaper, and a Phase I research design that distinguishes demonstrated work from proposed experiments.

Team: a solo-founder company today. [MATTHEW: advisors or consultants you would add, including a second ground-truth labeler if planned, and whether you plan NSF I-Corps. Name people only if they have agreed.]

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
3. **Defensible Phase I targets (Section 2).** The numeric goals are still proposed, not measured. The research design in `docs/research/phase1/` now states the hypothesis, the jq/sqlite3 baseline (including that 103 discovered sqlite3 items are not capabilities, and that generated operations are zero), and two additional official targets (Gitea and an existing MCP server). A short pilot, plus customer conversations, would still let you tighten the numbers before you submit.


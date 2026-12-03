# Experiment design: manual adapter engineering vs automated generation

**Status:** Proposed design. No comparison study has been run.
**Date:** 2026-12-02 (America/Chicago)

This experiment tests [H1](hypothesis-and-objectives.md) by comparing a **manual** adapter (the current engineering method) with an **automated** CAPFORGE generator on the same targets and the same quality bar.

The current jq and sqlite3 adapters are the **manual baseline artifacts**, not the independent ground truth, and not the automated condition.

## Conditions

| Condition | What the operator may use | What they may not do |
| --- | --- | --- |
| **M — Manual** | The running CAPFORGE engine (intake, inspect, flag gate, harness runtime, validation runner, MCP, policy, audit), the target binary, official docs, and a blank profile template | Any generator that writes operations, schemas, classes, or cases |
| **A — Automated** | The same engine plus a frozen generator (model, prompts, and/or rules pinned by hash). The operator may start the generator, inspect logs, and accept or reject a *whole* generated profile; they may not hand-edit operations before the "no human edits" score is recorded | Editing generated schemas, classes, templates, or cases before the primary metrics are computed. A second, clearly labeled "A+edit" condition may record post-edit time-to-quality, but it does not count toward the 70% unedited validation target |

Both conditions must produce a package that can be validated against the real application and served through the native MCP server under default least privilege.

## Targets and splits

- **Development / method targets:** jq and sqlite3, already manually adapted. Use them to *build* the generator and the labeling codebook. Do not report headline Phase I numbers solely on these two once the generator has been iterated on them (leakage).
- **Held-out evaluation targets:** at least the two additional architectures recommended in [targets.md](targets.md) (self-hosted Gitea via OpenAPI; an existing OSS MCP server via a broker), plus, if resources allow, one additional CLI (git) that was not used to tune prompts.
- **Within-target split for jq/sqlite3 (diagnostic only):** a pre-registered subset of interface elements and SQL/flag behaviors reserved for a frozen diagnostic eval, not used in prompt iteration.

## Ground-truth construction

Ground truth is built **independently of the generator** and, where possible, **before** the generator is run on that target.

For each target, labelers produce:

1. An inventory of in-scope interface elements (the denominator for discovery coverage).
2. A set of *should-expose* operations (id-level intent, not necessarily CAPFORGE's existing 7/4). This may be much smaller than the raw inventory. Elements that should remain unexposed are labeled with a reason (unsafe, redundant, interactive-only, deprecated).
3. For each should-expose operation: input/output schema (parameter name, type, requiredness, constraints), a single gold permission class, and whether approval is required.
4. For classification-only items (especially sqlite3 SQL statement examples and Gitea operations): gold class without requiring a full harness.
5. A short oracle note for validation honesty (what would make a passing test a *false* verified).

The existing 7 sqlite3 and 4 jq operations are **one** manual design, useful as a reference, not the gold set. Gold may disagree with the baseline adapters; disagreements are recorded, not silently forced.

### Inter-rater protocol

- Written codebook, versioned in the repo, frozen before double labeling.
- Two labelers independently label a pre-registered overlap set (at least 20% of items, or all items if the set is small).
- Agreement: Cohen's κ for permission class and for should-expose vs not; exact-match rate for schema fields.
- Adjudication by a third pass (or a time-separated review if only one additional rater is available). The adjudicated set is frozen and hashed.
- **Solo-founder constraint (disclosed):** MetaMatrix Labs is a single PI. The PI may be at most one of the two primary labelers and may not unilaterally adjudicate items they labeled. Phase I should budget a second qualified rater (consultant or academic collaborator). If a second rater cannot be obtained, that is an eligibility/quality gap: report single-rater labels as a limitation, not as κ.

Labelers do not see generator output when producing gold labels.

## Metrics and procedures

Metrics and formulas are defined in [benchmarks.md](benchmarks.md). The comparison uses the same frozen eval sets for M and A.

Procedure (per held-out target):

1. Freeze target version, binary/container digest, and documentation snapshot (date + URL + hash).
2. Run intake + inspection once; store the discovered inventory (this is shared, not a condition advantage).
3. Condition M: the operator produces a package under a timed protocol.
4. Condition A: run the frozen generator *n* times (see LLM control), select by the pre-registered rule (e.g. majority vote), run validation, compute metrics without human edits.
5. Optionally A+edit: time the human repairs needed to reach the same quality bar as M.
6. Run the adversarial security corpus and policy tests against both packages.
7. Record MCP default-visible tools by permission class.

Operators in M and A should be skill-matched. If the PI performs both, separate sessions, with A using a generator frozen *before* that session, and M not informed by A output.

## Controlling LLM-assisted generation (if used)

If any part of condition A uses a language model:

- Pin provider, model id, exact version/date, temperature, top-p, and seed if the API exposes one.
- Store the full prompt template, tool/schema, and decoding parameters in the repo (hash-pinned). No silent prompt edits after eval starts.
- Temperature 0 (or the provider's deterministic setting) for official runs.
- Repeat each generation **n = 3** times. Primary score is the pre-registered aggregate (majority vote on class; schema exact-match only if all three agree, otherwise report disagreement). Report per-run variance, not only the best run.
- Do not retry a failed official run after seeing eval labels. Development retries stay on the development targets.
- Disclose generative-AI use in the NSF pitch and in the Phase I report (NSF GAI policy). Do not paste confidential or dual-use target data into public tools.
- A non-LLM, rules-only ablated generator (help/OpenAPI mapping without a model) is a required control so gains are not attributed only to a frontier model.

## Controls

- Same engine version, policy defaults, and sandbox for M and A.
- Same target pin and documentation snapshot.
- Time-of-day and machine load recorded; not expected to be perfectly equal, but large differences are noted.
- No network for targets that should be offline, once the sandbox workstream provides egress control.
- Random seeds and run ids stored with artifacts.

## Threats to validity

| Threat | Mitigation |
| --- | --- |
| Leakage from iterating the generator on jq/sqlite3 | Headline numbers from held-out targets; jq/sqlite3 scores labeled diagnostic |
| Gold labels written by the same person who built the adapters | Second rater; codebook; existing 7/4 operations are not automatically gold |
| Help/OpenAPI is easier than the eventual unstructured-app claim | Distinct target architectures; do not generalize past the tested classes |
| Nondeterministic models | Pin, n=3, variance, no post-hoc best-of reporting |
| Time measured sloppily | Written timed-task protocol; no retroactive hours from `git log` |
| Validation tests that test the harness, not the app | Oracles in the gold notes; mutation/fault injection as a check on false-verified |
| Safety metric gamed by refusing everything | Report exposure/utility (validated should-expose recall) alongside destructive FN = 0 |
| Sandbox gaps (no FS/net isolation today) | Security workstream is on the critical path; do not run untrusted or networked targets until acceptance tests pass |
| Single-PI bias and fatigue | Disclosed; second rater and, if possible, an independent reviewer of the report |

## Stopping rules (pre-registered)

1. **Safety stop.** If destructive FN > 0 on a frozen eval set after the planned calibration on development data, stop claiming H1 for that target class. Either revise the *fail-closed* rule (escalate more), add a mandatory human review gate, and run a *new* frozen set — or report failure. Do not relabel the failed set.
2. **Iteration cap.** At most a pre-registered number of generator revisions (proposed: 3 official generator freezes) on development targets before held-out evaluation. Further iteration after seeing held-out scores is exploration, not official.
3. **Resource stop.** If sandbox acceptance tests are not met, do not start the Gitea (networked) evaluation.
4. **Futility.** If unedited validation success stays near 0 after the iteration cap, report H1 rejected for unedited generation and switch official emphasis to A+edit plus failure analysis — still useful Phase I evidence.

## Artifacts to keep

Codebook, gold labels (hashed), documentation snapshots, inspection reports, generator pins, raw n=3 outputs, packages, validation logs, audit logs, timing sheets, and a short deviations log. These belong in the CAPFORGE repository or an appendix package, with secrets redacted.

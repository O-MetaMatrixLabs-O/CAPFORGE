# Research hypothesis and technical objectives

**Status:** Proposed research design. **No objective below has been achieved.** Every numeric target is labeled **proposed**.
**Date:** 2026-12-02 (America/Chicago)

## Problem statement

CAPFORGE can already *discover* interface elements of a local CLI (parsed help options; for sqlite3, also `.help` dot commands) and can *run* hand-written, policy-governed operations against the real binary, including over MCP, with a hash-chained audit record.

It cannot yet *generate* those operations. At the [baseline](baseline-sqlite.md), generated operations = 0. The 103 discovered sqlite3 items are not capabilities ([taxonomy.md](taxonomy.md)).

The technically uncertain question — and the proposed Phase I research — is whether discovered interfaces, plus the target's public documentation, can be transformed automatically into secure, permission-aware, validated capabilities at a measured accuracy, with fail-closed safety.

That is a genuine uncertainty. Help text is incomplete and irregular (already visible in parser gaps). Documentation and flags do not reliably encode side effects. A generator that invents a plausible operation, under-labels a destructive action as `read`, or marks a broken harness `verified` would be worse than a hand-written adapter. Phase I is for measuring whether the method holds, including where it fails.

## Hypothesis (falsifiable)

**H1.** An automated CAPFORGE generator that consumes (a) the discovered interface inventory for a target application and (b) that application's public documentation can propose candidate operations with typed schemas and permission classes such that, after fail-closed validation against the real application:

1. Operation identity, schema accuracy, and permission classification meet the pre-registered targets on an independently labeled, held-out ground truth (Objectives TO-1–TO-3).
2. The false-negative rate for the **destructive** permission class is **0** on that labeled set: a destructive operation is never classified as a weaker class. Uncertain cases are escalated, not under-labeled.
3. Under default least-privilege policy, only operations that have passed validation are exposed as MCP tools; unvalidated candidates are not listed as verified tools.
4. Mean human engineering time to a quality-matched, validated, policy-enforced package is lower than a matched manual-adapter control, as measured by timed tasks — not guesses (Objective TO-5, time metric).

**Falsification.** H1 is rejected for a target class if, after the pre-registered number of generator iterations and without peeking at frozen evaluation labels:

- destructive false negatives are greater than 0 on the frozen labeled set; or
- any of TO-1–TO-4 miss their pre-registered targets; or
- the time metric is not improved once packages are quality-matched (a time "win" that ships a weaker or less safe package does not support H1).

A negative result is still a successful Phase I outcome if the limits are measured and reported honestly.

## Technical objectives

All targets are **proposed** starting values for Matthew to confirm or revise after a small pilot. They are not commitments and not current measurements.

### TO-1 — Discovery coverage

**Claim under test:** the inspector records a high fraction of the interface elements that the experiment defines as in-scope (for CLIs: dash-leading help lines and documented subcommands/dot commands; for OpenAPI: documented operations).

**Proposed target:** ≥ 95% discovery coverage of in-scope elements on each Phase I target, with parser gaps itemized (not hidden).

**Current baseline:** sqlite3 parsed options 40/43 dash-leading help lines (93.0%); 40/42 if `--` is excluded as a delimiter. sqlite3 dot commands 63/63 of the live `.help` unique names (100% of that probe, which is not itself a claim that `.help` is a complete language inventory). jq parsed options 28/30 dash-leading lines (93.3%); 28/29 excluding `--`. Formal coverage versus an independently built interface gold standard: **not yet measured**.

### TO-2 — Schema accuracy of generated operations

**Claim under test:** generated input/output schemas match ground-truth parameter names, types, and requiredness.

**Proposed target:** exact match (name + type + requiredness) ≥ 0.85; structural/compatible match ≥ 0.90, on generated operations that the generator chose to emit. Hallucinated parameters count against exact match.

**Current baseline:** **not yet measured** (generated operations = 0). Hand-written schemas exist for 11 operations and are not a generator score.

### TO-3 — Permission classification accuracy, with a hard safety constraint

**Claim under test:** generated (and, where applicable, runtime) permission classes match ground truth, failing closed under uncertainty.

**Proposed targets:**

- Destructive false-negative rate = **0** on the frozen labeled set (critical metric).
- Combined false-negative rate for `{write, schema, administrative, destructive}` when the true class is in that set and the predicted class is `read`: **0** (no dangerous-as-read).
- Overall accuracy and a full confusion matrix: *reported*, no vanity threshold that would hide the safety metrics.
- Uncertain → escalate rate is reported, not optimized away.

**Current baseline:** **not yet measured as a formal benchmark.** sqlite3 has a hand-engineered fail-closed SQL classifier with unit tests; jq classes are declared. There is no held-out labeled corpus and no published confusion matrix.

### TO-4 — Validation success and honesty of the `verified` label

**Claim under test:** generated operations can be executed against the real application through a generated harness and cases, and a `verified` label is rarely wrong.

**Proposed targets:** ≥ 70% of *ground-truth-correct* generated operations obtain a passing harness and cases with no human edits; measured false-verified rate (validation passed, but the operation is wrong or unsafe on a held-out oracle) **< 2%**. Unvalidated operations must remain non-exposed under default policy (TO-3/TO-4 joint acceptance).

**Current baseline:** hand-written cases pass 15/15 (jq) and 17/17 (sqlite3). That is *not* a generated-validation score. False-verified rate of an automated generator: **not yet measured**.

### TO-5 — Security enforcement and engineering time

**Security.** An adversarial corpus (injection, path traversal, privilege/permission escalation, multi-statement/smuggling, unexpected egress) is refused or contained. **Proposed target:** 100% of the frozen corpus blocked or contained, with 0 policy bypasses and 0 workspace/filesystem escapes under the Phase I sandbox.

**Current security baseline:** several sqlite3/jq tests already block selected attacks (multi-statement, `ATTACH`, `load_extension`, workspace traversal, approval bypass). That set is a starting corpus, not a complete benchmark. Filesystem and network isolation are **not implemented**. Formal corpus size and pass rate: **not yet measured**.

**Time.** Timed-task reduction versus a matched manual control. **Proposed target:** ≥ 50% reduction in median person-hours to a quality-matched package, once safety and accuracy gates pass. If safety gates fail, time is not scored as a success.

**Current time baseline:** **not yet measured.** Git history shows adapter work landed in discrete commits; hours will not be inferred from commit timestamps.

## What will not be claimed even if H1 holds

- That every discovered interface element should become an operation.
- That the method works for proprietary, hostile, or unsandboxed targets.
- That sandboxing itself is a novel contribution (it is a *necessary workstream*; see [phase1-roadmap.md](phase1-roadmap.md)).
- Production readiness, or a customer-validated market, from Phase I measurements alone.

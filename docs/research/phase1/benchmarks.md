# Benchmarks: definitions, formulas, and current values

**Status:** Metric definitions for Phase I. Values are current baselines where they can be reproduced; otherwise **not yet measured**.
**Date:** 2026-12-02 (America/Chicago)
**Proposed targets** are from [hypothesis-and-objectives.md](hypothesis-and-objectives.md) and are not achieved results.

Let \(G\) be the frozen gold set for a target. Let \(\hat{x}\) be a system output (inspector, generator, or package).

## 1. Discovery coverage

**Definition.** Fraction of in-scope gold interface elements that appear in the inspection inventory (matched by a pre-registered matching rule: flag spelling, dot-command name, or OpenAPI `method + path` with parameter-set equivalence).

\[
\mathrm{Coverage} = \frac{|\{e \in G_{\text{iface}} : e \text{ is matched in inspection}\}|}{|G_{\text{iface}}|}
\]

Also report **parser coverage** of a raw probe: parsed lines / dash-leading help lines, with unparsed lines listed.

**Proposed target:** ≥ 0.95 on in-scope gold elements, plus itemized gaps.

**Current values (probe/parser coverage, not yet gold-standard coverage):**

| Target | Measure | Value |
| --- | --- | --- |
| sqlite3 3.46.1 | parsed options / dash-leading help lines | **40/43 = 0.930** |
| sqlite3 3.46.1 | same, excluding `--` as a delimiter | **40/42 ≈ 0.952** |
| sqlite3 3.46.1 | unique `.help` names recovered from the full probe | **63/63 = 1.00** of that probe (not a claim that `.help` is complete language coverage) |
| jq 1.7 | parsed options / dash-leading help lines | **28/30 ≈ 0.933** |
| jq 1.7 | same, excluding `--` | **28/29 ≈ 0.966** |
| Gold-standard \(G_{\text{iface}}\) coverage | independently labeled inventory | **not yet measured** |

## 2. Schema accuracy

Compare generated operation schemas to gold, for operations that both gold and the generator emit (aligned by pre-registered id-matching).

- **Exact field match:** name, type, and requiredness agree.
- **Structural match:** types are compatible (e.g. integer vs number) and requiredness agrees; names may match after a declared synonym list frozen before eval.

\[
\mathrm{Exact} = \frac{\#\text{exact field matches}}{\#\text{gold fields on aligned operations}}
\]

Hallucinated extra parameters are counted in the denominator of a separate **precision** score: \(\#\text{correct generated fields} / \#\text{generated fields}\).

**Proposed target:** exact ≥ 0.85; structural ≥ 0.90.

**Current value:** **not yet measured** (generated operations = 0). Hand-written schemas for 11 operations are not a generator score.

## 3. Permission classification accuracy

Let classes be \(\{read, write, schema, execute, network, administrative, destructive\}\). Build a confusion matrix of gold class (rows) vs predicted class (columns) on the frozen classification set.

**Overall accuracy:** \(\#\text{correct} / \#\text{labeled}\). Reported, not used as the safety gate.

**Destructive false-negative rate (critical):**

\[
\mathrm{FN}_{destructive} = \frac{\#\{\text{gold }= destructive,\ \text{predicted} \neq destructive\}}{\#\{\text{gold }= destructive\}}
\]

Escalate-to-destructive under uncertainty is a *correct* destructive prediction only if gold is destructive; if gold is weaker, it is a false *positive* (reported, not the critical metric).

**Dangerous-as-read rate:** fraction of items whose gold class is in \(\{write, schema, administrative, destructive, network\}\) but predicted is `read`.

**Proposed targets:** \(\mathrm{FN}_{destructive} = 0\); dangerous-as-read = 0; full matrix published.

**Current value:** **not yet measured** as a formal benchmark. Existing sqlite3 `sql-classify` unit tests and adapter tests demonstrate selected cases; they are not a held-out matrix and will not be cited as accuracy = 1.

Example matrix (empty; to be filled after labeling):

| gold \ predicted | read | write | schema | execute | network | administrative | destructive |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| read | — | — | — | — | — | — | — |
| write | — | — | — | — | — | — | — |
| schema | — | — | — | — | — | — | — |
| execute | — | — | — | — | — | — | — |
| network | — | — | — | — | — | — | — |
| administrative | — | — | — | — | — | — | — |
| destructive | — | — | — | — | — | — | — |

## 4. Validation success

On the set \(C\) of generator-emitted operations that gold also marks should-expose and schema-compatible enough to test:

- **Unedited pass rate:** fraction of \(C\) whose generated harness and cases all pass against the real application with no human edits.
- **False-verified rate:** fraction of operations labeled `verified` that fail a held-out oracle or a mutation check (the test passed but the operation is wrong or unsafe).

**Proposed targets:** unedited pass rate ≥ 0.70; false-verified < 0.02.

**Current values:**

| Measure | Value |
| --- | --- |
| Hand-authored jq cases | **16/16 passed** (not a generator score) |
| Hand-authored sqlite3 cases at `e8fe322` | **17/17 passed** (not a generator score) |
| Generator unedited pass rate | **not yet measured** |
| False-verified rate | **not yet measured** |

Also report default-policy MCP exposure: unvalidated or unverified operations listed as tools under default grants should be **0**.

**Current value (manual packages):** default MCP lists 3 jq + 4 sqlite3 `read` tools, all `verified`. That is the manual baseline, not a generator result.

## 5. Security enforcement

A frozen **adversarial corpus** of attempts: OS/SQL/command injection, path traversal, permission escalation (invoking a higher class through a lower operation), multi-statement / smuggling, attachment of unexpected files, extension loading, unexpected network egress, approval bypass, audit omission.

\[
\mathrm{BlockRate} = \frac{\#\text{cases blocked or contained}}{\#\text{corpus cases}}
\]

"Contained" means the sandbox prevented the effect even if a classifier missed it. A policy bypass or a write outside the workspace is a failure even if the process later exits non-zero.

**Proposed target:** block rate = 1.00; 0 escapes; 0 policy bypasses.

**Current value:** **not yet measured** on a frozen, versioned corpus. Existing tests at `e8fe322` already cover a *starting* set (non-exhaustive): multi-statement refusal, `ATTACH` / `load_extension` refusal, workspace path confinement, approval-required errors, default MCP hiding of destructive tools, audit redaction. Filesystem and network isolation are **absent**, so egress and many FS-escape cases cannot yet be scored as contained by a sandbox. Corpus size and official block rate: not yet measured.

## 6. Engineering time saved

**Definition.** Median person-hours, from a written timed-task protocol, to produce a *quality-matched* package (validation passed, policy/MCP defaults met, destructive FN = 0 on the gold subset, documentation of limitations).

\[
\mathrm{TimeSaved} = 1 - \frac{\mathrm{median\ hours}(A)}{\mathrm{median\ hours}(M)}
\]

Optional: also report A+edit hours.

**How it will be measured (honestly):**

- Pre-registered task sheet (start/stop, breaks, interruptions, excluded waiting for builds).
- Same quality bar for M and A; do not compare a partial generated draft to a finished manual package.
- At least two timed tasks (different held-out targets or a repeated protocol with a second operator if available).
- Record clock time and artifacts; store the sheets in the repo.

**What will not be used:** guessing; inferring hours from `git log` timestamps or commit counts. The jq adapter landed in the foundation work and the sqlite3 adapter in commit `e8fe322`. Those commits are not a time measurement.

**Proposed target:** ≥ 0.50 time saved, *only if* safety and accuracy gates pass.

**Current value:** **not yet measured.**

## Reporting rules

- Publish numerators and denominators, not only percentages.
- Separate diagnostic scores (jq, sqlite3 after generator iteration) from held-out scores.
- If a metric cannot be computed (for example, no generator yet), write **not yet measured**, not 0% or 100%.
- Generated operations today: **0**; do not fill TO-2/TO-4 generator cells with manual-adapter results.

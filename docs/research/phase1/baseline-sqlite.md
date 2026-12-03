# Experimental baseline: sqlite3 adapter (and jq slice)

**Recorded:** 2026-12-02 (America/Chicago)
**Status:** Baseline for proposed Phase I experiments, not a Phase I result.

This document freezes the experimental starting point. Regeneration commands are at the end. The frozen machine-readable snapshot is [data/baseline-e8fe322.json](data/baseline-e8fe322.json).

## Pins

| Item | Value |
| --- | --- |
| Git commit (sqlite3 adapter) | `e8fe322e0b70ce173657dc4a693dab011b96d7d2` |
| Branch | `feat/sqlite-adapter` (`origin/feat/sqlite-adapter`) |
| Pull request | [PR #2](https://github.com/O-MetaMatrixLabs-O/CAPFORGE/pull/2) — merged to `main` 2026-12-02 at 11:37 p.m. America/Chicago (`f7302cc`). Baseline remains the adapter commit, not the merge commit. |
| `origin/main` at docs-branch creation | `a086053610caf15554009ad3916348b02eebcdf8` (PR #1, jq slice only) |
| sqlite3 version | **3.46.1** (`3.46.1 2024-08-13 09:16:08 c9c2ab54ba1f5f46360f1b4f35d849cd3f080e6fc2b6c60e91b16c63f69aalt1 (64-bit)`) |
| Debian package (dev box) | `3.46.1-7+deb13u2` |
| `/usr/bin/sqlite3` sha256 | `01e2610becea4b6e85b14e905a05ccfaf418f4b715f3c7641fc2fd5fc9df5da9` |
| jq version | jq-1.7 |
| `/usr/bin/jq` sha256 | `b0b41584d8c82894b00e6963b1ec25ee8a22645993796eb373fea831c34a30be` |

The jq adapter is on `main` (PR #1). The sqlite3 adapter is also on `main` (PR #2, merged 2026-12-02, 11:37 p.m. America/Chicago). The sqlite3 numbers below were verified in a worktree of `e8fe322`, where `pnpm test` reported **14 files, 67 passed**. If the adapter later changes, re-run the measurement and pin a new SHA.

Primary source for the hand-written vs derived split on that branch: `adapters/sqlite3/DERIVATION.md` at `e8fe322`.

## What the baseline demonstrates

Against the *real* `/usr/bin/sqlite3` 3.46.1 binary (not a mock):

- Intake pins the executable path and sha256.
- Inspection runs `-version`, `-help`, and an additional `.help` probe, and records evidence with provenance.
- A **hand-written** adapter profile declares 7 operations in four permission classes (`read`, `write`, `schema`, `destructive`).
- Synthesis offers those operations only if required flags were observed (all 7 of 7 were offered).
- 17 hand-authored validation cases all pass against the real binary (17/17).
- Default least-privilege MCP exposure shows only the 4 `read` tools. Write, schema, and destructive tools stay hidden until they are granted *and* approved. Destructive execution, when authorized, runs against a throwaway database copy.
- Runtime enforcement is stronger than labels: `sqlite3.query` opens the database read-only (`-readonly`; a `-cmd PRAGMA query_only=ON` was dropped after it broke on sqlite3 3.54); every caller-supplied SQL statement is classified by a fail-closed lexer plus SQLite `EXPLAIN` opcodes (`packages/engine/src/sql-classify.ts`, ADR-0012 on the PR #2 branch); multi-statement input, dot-commands in SQL, `ATTACH`, `load_extension`, and unclassifiable input are refused.
- Workspace path confinement rejects path traversal outside the workspace.

What it does **not** demonstrate:

- Automatic generation of operations, schemas, permission classes, or validation cases from the discovered inventory (**generated operations: 0**).
- Filesystem or network isolation (still Planned; see [phase1-roadmap.md](phase1-roadmap.md)).
- A formal, independently labeled benchmark with a permission-class confusion matrix. Unit and integration tests exist; they are not that benchmark.
- Engineering time (not measured; do not infer hours from git history).

## Verified counts (sqlite3 3.46.1 at `e8fe322`)

| Quantity | Count | Notes |
| --- | ---: | --- |
| Dash-leading lines in `sqlite3 -help` | 43 | Raw help inventory |
| Observed (parsed) CLI options | **40** | Parser gaps listed below |
| Unique dot commands from `.help` | **63** | Complete versus the full probe output |
| Discovered interface elements | **103** | 40 + 63. **Not capabilities.** |
| Candidate operations (pipeline artifact) | n/a | This stage does not exist yet; see [taxonomy.md](taxonomy.md) |
| Generated operations | **0** | |
| Manually implemented operations | **7** | All status `verified` after validation, confidence 0.95 |
| Hand-authored validation cases | **17** | 17/17 passed |
| Default MCP-visible tools | **4** | The `read` operations only |
| Recorded "not exposed" features | 32 | 14 inaccessible + 18 inferred, per derivation notes |
| Used flags in harnesses | 8 | `-version`, `-batch`, `-bail`, `-readonly`, `-safe`, `-nofollow`, `-json`, `-cmd` |
| Explicitly excluded options | 16 | Includes `-cmd` as a *user-supplied* option; the query harness still uses a *harness-controlled* `-cmd` |
| Monorepo tests at this commit | **67 / 67** | Whole suite, not sqlite-only |

Parser gaps for the 3 unparsed help lines: `--` (end-of-options delimiter), `-A ARGS...` (archive invocation form), `-[no]header` (bracket optional-prefix syntax). These are documented coverage gaps, not hidden capabilities.

## Verified counts (jq 1.7, same commit and also on `main`)

| Quantity | Count | Notes |
| --- | ---: | --- |
| Dash-leading option lines in `jq --help` | 30 | Raw help inventory |
| Observed (parsed) CLI options | **28** | Unparsed: `--slurpfile name file` (heuristic RE-2) and `--` (end-of-options) |
| Generated operations | **0** | |
| Manually implemented operations | **4** | `jq.version`, `jq.eval`, `jq.validate_json`, `jq.eval_to_artifact` |
| Hand-authored validation cases | **16** | 16/16 passed |
| Default MCP-visible tools | **3** | The `read` operations; `jq.eval_to_artifact` is `write` and hidden without grant + approval |

## How to regenerate every number

Run these on a Linux machine with the pinned binaries, or record a new snapshot if the binary differs and say so.

### 0. Confirm binaries

```bash
sqlite3 -version
# expected: starts with 3.46.1
sha256sum "$(command -v sqlite3)"
# expected: 01e2610becea4b6e85b14e905a05ccfaf418f4b715f3c7641fc2fd5fc9df5da9

jq --version
# expected: jq-1.7
sha256sum "$(command -v jq)"
# expected: b0b41584d8c82894b00e6963b1ec25ee8a22645993796eb373fea831c34a30be
```

If the hashes differ, discovery *counts* may still match a different build of the same version; do not silently reuse the frozen sha256.

### 1. Discovery counts (help parser + `.help`)

From a CAPFORGE checkout that contains this pack:

```bash
python3 docs/research/phase1/scripts/measure-baseline.py --compare-frozen
```

This ports `parseHelpOptions` from `packages/engine/src/inspect.ts` at `e8fe322` and counts unique dot commands from:

```bash
sqlite3 -batch -bail -safe :memory: .help
```

`--compare-frozen` exits 0 only if live observed-option, dash-line, and dot-command counts match [data/baseline-e8fe322.json](data/baseline-e8fe322.json).

To inspect the raw inventories without the script:

```bash
sqlite3 -help 2>&1 | grep -cE '^[[:space:]]+-'
# 43 dash-leading lines
sqlite3 -batch -bail -safe :memory: .help | awk '/^\s*\.[A-Za-z]/ {print $1}' | sort -u | wc -l
# 63 unique names
```

Do **not** regenerate dot-command counts from an evidence excerpt. Inspection stores only the first 4,000 bytes of probe output in `excerpt` (`inspect.ts`). Always parse the full process output.

### 2. Manual operations, validation cases, MCP visibility

These are not inferred from help text. Recount from source at `e8fe322`:

```bash
git fetch origin && git checkout e8fe322e0b70ce173657dc4a693dab011b96d7d2
# sqlite3 operations and cases: adapters/sqlite3/src/index.ts
# jq operations and cases:     adapters/jq/src/index.ts
```

- Operation ids are the `id` fields on each profile operation (7 sqlite3, 4 jq).
- Validation cases are the profile `validation.cases` array (17 sqlite3, 15 jq), not generated.
- Default MCP visibility follows least-privilege policy: classes in `APPROVAL_REQUIRED_CLASSES` (`write`, `schema`, `network`, `administrative`, `destructive`) are hidden until granted and approved. That yields 4 visible sqlite3 tools and 3 visible jq tools under the default grant.

On the PR #2 worktree, `pnpm test` also exercises an external MCP client against sqlite3, including that `sqlite3.destructive` stays hidden until grant + approval.

### 3. Test total (67)

```bash
# worktree or checkout of e8fe322, with dependencies installed
CI=true pnpm test
# recorded: 14 files, 67 passed, 0 failed (2026-12-02, Node 24, the real jq 1.7 and sqlite3 3.46.1)
```

On `main` at `a086053` (no sqlite3 adapter) the suite is 46 tests. Do not mix the two totals.

### 4. Optional: TypeScript inspect path (authoritative parser)

In a worktree of `e8fe322` after `pnpm install --frozen-lockfile`, the live engine inspect of sqlite3 and jq is the authoritative parser. The Python script is a documented port used so this docs branch (based on `main`) can still regenerate discovery counts. If port and engine ever disagree, trust the TypeScript function `parseHelpOptions` in `packages/engine/src/inspect.ts` at the pinned commit and update the port.

## Honesty constraints for later writing

- Do not say "103 capabilities" or "103 operations."
- Do not say the sqlite3 adapter is generated, inferred, or synthesized in the sense of automatic profile generation.
- Do not cite 67 as a sqlite-only result.
- Do not treat unit-test pass rates as formal benchmark scores for schema accuracy or permission-classification accuracy.
- Engineering time for the jq and sqlite3 adapters is **not yet measured**.

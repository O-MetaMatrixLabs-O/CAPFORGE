# sqlite3 adapter: hand-written vs derived from inspection

Recorded 2026-12-02 against sqlite3 **3.46.1** (Debian `3.46.1-7+deb13u2`) on the development box.
CI prints `sqlite3 -version` on each run; this file is not auto-updated from the runner.

This measurement exists so SBIR targets about "generated" capabilities stay honest. Automatic profile
generation (HAR-2 / M2(b)) is still **Planned**. This adapter follows the same pattern as jq:
a human-written profile, gated by what inspection actually observes.

## Derived from inspection (probes against the real CLI)

| Item | Count | Source |
| --- | ---: | --- |
| Reported version | 1 (`3.46.1`) | `sqlite3 -version`, evidence `ev:version` |
| Observed CLI options | 40 | `sqlite3 -help`, parsed with per-line evidence |
| Dot commands | 63 | `sqlite3 -batch -bail -safe :memory: .help`, evidence `ev:dot-commands` |
| Operations offered after the flag gate | 7 of 7 profile operations | every `requiresOptions` flag was present in help |
| Features recorded as not exposed | 32 | unused observed options, plus excluded options |

Per-invocation, the *class* of a caller-supplied statement (`read` / `write` / `schema` /
`destructive`) is derived from SQLite's own parser via `EXPLAIN` opcodes, not from a regex.

## Hand-written (not generated)

| Item | Count |
| --- | ---: |
| Operation templates (ids, argv, I/O contracts, permission classes, guards) | 7 |
| Validation cases | 17 |
| Explicitly excluded option reasons | 16 |
| Documented limitations | 7 |
| Adapter profile source | 515 lines (`src/index.ts`) |
| SQL classifier (lexer, keyword rules, PRAGMA allowlist, opcode cross-check) | 701 lines |
| Workspace path confinement | 85 lines |
| Seed helper for throwaway test databases | 33 lines |

**None of the seven operations were generated from help text.** If inspection had failed to
observe a required flag (for example `-readonly`), that operation would have been recorded as
`unsupported` and omitted from the capability map — the same gate as the jq adapter.

## How to read this for SBIR

A defensible claim today is: CAPFORGE can *inspect* a second real CLI, *gate* a hand-written
profile on observed flags, *enforce* permission classes at runtime, and *validate* the result
against the real binary (17/17 cases in this tree, plus MCP grant/approval tests).

It is **not** yet true that CAPFORGE generates an adapter profile from inspection with a
measurable unedited pass rate. That is the HAR-2 target, and this file is the baseline against
which that target should be judged.

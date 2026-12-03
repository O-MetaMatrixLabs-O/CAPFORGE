# CAPFORGE Phase I research design

**Status:** Research design (not results). Recorded 2026-12-02 (America/Chicago).
**Nothing in this folder has been submitted to NSF.** Numeric targets in the hypothesis and benchmarks documents are *proposed*, not achieved.

This pack grounds a potential NSF SBIR Phase I Project Pitch in the actual jq vertical slice (on `main` after PR #1) and the sqlite3 adapter landed in [PR #2](https://github.com/O-MetaMatrixLabs-O/CAPFORGE/pull/2) (merged to `main` 2026-12-02, 11:37 p.m. America/Chicago; baseline still pinned to `e8fe322`). It keeps **discovery** strictly separate from **capability generation**.

The research question is whether CAPFORGE can *automate the transformation* of discovered software interfaces into secure, permission-aware, validated capabilities — not whether it can parse `--help`.

## Documents

| File | Contents |
| --- | --- |
| [baseline-sqlite.md](baseline-sqlite.md) | Experimental baseline, pinned to commit `e8fe322e0b70ce173657dc4a693dab011b96d7d2` and sqlite3 3.46.1, with commands to regenerate every discovery number |
| [taxonomy.md](taxonomy.md) | Definitions and verified counts for jq and sqlite3. The 103 discovered sqlite3 items are **not** capabilities |
| [automation-inventory.md](automation-inventory.md) | Per pipeline stage: automated vs hand-engineered vs runtime-enforced, with file references |
| [hypothesis-and-objectives.md](hypothesis-and-objectives.md) | Falsifiable hypothesis and 5 technical objectives with proposed quantitative targets |
| [experiment-design.md](experiment-design.md) | Manual vs automated comparison: ground truth, metrics, controls, LLM nondeterminism, threats to validity, stopping rules |
| [benchmarks.md](benchmarks.md) | Definitions and formulas; current values where measured, otherwise "not yet measured" |
| [targets.md](targets.md) | Recommended additional architecturally different targets |
| [related-work-and-novelty.md](related-work-and-novelty.md) | Competing approaches, with citations actually opened, and what is *not* novel |
| [phase1-roadmap.md](phase1-roadmap.md) | 6–12 month plan, milestones, risks, acceptance criteria; sandboxing as a critical workstream |
| [data/baseline-e8fe322.json](data/baseline-e8fe322.json) | Frozen counts used throughout this pack |
| [scripts/measure-baseline.py](scripts/measure-baseline.py) | Regenerates live discovery counts and optionally compares them to the freeze |

The NSF Project Pitch working draft that reflects this direction is `docs/funding/sbir/project-pitch-working-draft.md`. It remains **DRAFT — NOT FOR SUBMISSION**.

## Corrections to earlier summaries

The owner's 2026-12-02 baseline (40 options, 63 dot commands, 7 operations, 17 validation cases, 67 tests) is *directionally* right and is used as the starting point. Verification against PR #2 code and tests required these precise corrections:

1. **40 options** are *successfully parsed* `sqlite3 -help` lines, not a complete inventory. `sqlite3 -help` has **43** dash-leading lines; three are not parsed (`--`, `-A ARGS...`, `-[no]header`). See [taxonomy.md](taxonomy.md).
2. **63** unique dot commands were confirmed against the *full* `.help` output, not only the 4,000-byte evidence excerpt.
3. **103** (= 40 + 63) are discovered *interface elements*. They are **not** executable capabilities.
4. **Generated operations today: 0.** All 7 sqlite3 operations and all 4 jq operations were written by hand. "Synthesized" in earlier journal text means the engine instantiated a hand-written profile after a flag gate, not that a generator wrote the profile.
5. **67 tests** is the *entire monorepo suite* at `e8fe322` (jq + sqlite3 + engine + MCP + docs-sync), not 67 sqlite-only tests.
6. The sqlite3 adapter is now on `main` (PR #2 merged 2026-12-02, 11:37 p.m. America/Chicago). The experimental baseline remains pinned to `e8fe322` so counts can be regenerated against a fixed SHA. Do not mix those numbers with a later adapter revision without re-measuring.

## Rules used in this pack

- Distinguish demonstrated work from proposed research.
- Never treat a discovered flag, route, or dot command as a capability.
- Label every quantitative target as **proposed** unless a measurement is cited.
- Say **not yet measured** rather than guess (especially engineering time).
- Do not submit, register, or apply for funding from this work.

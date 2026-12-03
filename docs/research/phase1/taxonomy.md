# Taxonomy: discovered interfaces are not capabilities

**Recorded:** 2026-12-02 (America/Chicago)
**Pins:** commit `e8fe322e0b70ce173657dc4a693dab011b96d7d2` (PR #2, now on `main`), sqlite3 3.46.1, jq 1.7. See [baseline-sqlite.md](baseline-sqlite.md).

This document defines the terms used in the Phase I research design and reports verified counts. The central rule:

> The 103 discovered sqlite3 items (40 parsed CLI options + 63 unique dot commands) are **discovered interface elements**. They are not candidate operations, not generated operations, not capabilities, and not MCP tools.

## Definitions

| Term | Meaning | Current pipeline status |
| --- | --- | --- |
| **Discovered interface element** | An observed, parsed atom of a target's interface, recorded with evidence and provenance (for example a CLI flag from `--help`, a sqlite3 dot command from `.help`, later an OpenAPI path+method). Being discovered means only that inspection saw it. | Implemented for local-CLI help/version (and sqlite3 `.help` as an additional probe). |
| **Candidate operation** | A proposed, named operation derived from interface elements and/or documentation: a suggested id, input/output schema, permission class, and evidence links — *not yet* a harness and *not yet* validated. | **Does not exist as a pipeline artifact today.** Proposed for Phase I. |
| **Generated operation** | A candidate that an automated generator produced (templates, schemas, permission class, draft validation cases) without a human writing that operation's profile entry. | **0.** Automatic profile generation is Planned / now In research. |
| **Manually implemented operation** | An operation whose id, argv/harness template, I/O contract, permission class, guards, and validation cases were written by a person and then gated on observed flags. | Current jq and sqlite3 adapters. |
| **Validated capability** | An operation that has passed the target's declared validation cases against the *real* application and has been promoted to discovery status `verified` in the capability map. Validation evidence is the case results, not the mere existence of a profile entry. | 4 jq + 7 sqlite3 operations, each `verified` after 15/15 and 17/17 cases respectively. |
| **Exposed MCP tool** | A validated (or otherwise packaged) operation that the native MCP server lists to a client under the *active policy and grants*. Default least privilege hides approval-required classes. | Default: 3 jq + 4 sqlite3 `read` tools. |

Related existing terms, unchanged:

- Discovery statuses: `verified` / `inferred` / `inaccessible` / `unsupported`.
- Permission classes: `read`, `write`, `schema`, `execute`, `network`, `administrative`, `destructive`.
- `APPROVAL_REQUIRED_CLASSES`: `write`, `schema`, `network`, `administrative`, `destructive`.

"Usable capability" is not used as a count. If a sentence needs it, it means a **validated capability** that policy would allow a given caller to invoke — a policy-relative subset of validated capabilities, not a fourth inventory from help text.

## sqlite3 (3.46.1, `e8fe322`)

| Layer | Count | Evidence |
| --- | ---: | --- |
| Discovered interface elements | **103** | 40 parsed options + 63 unique dot commands |
| of which: parsed CLI options | **40** | `parseHelpOptions` on `sqlite3 -help` |
| of which: unparsed dash-leading help lines | **3** of 43 | `--`, `-A ARGS...`, `-[no]header` |
| of which: unique `.help` dot commands | **63** | full `.help` probe, not the 4,000-byte excerpt |
| Candidate operations | n/a (0 artifacts) | Stage not implemented |
| Generated operations | **0** | `DERIVATION.md` at `e8fe322`: "None of the seven operations were generated from help text." |
| Manually implemented operations | **7** | `adapters/sqlite3/src/index.ts` |
| Validated capabilities | **7** | 17/17 hand-authored cases passed; all 7 marked `verified` (confidence 0.95) |
| Exposed MCP tools (default least privilege) | **4** | `read` only |

### Manually implemented sqlite3 operations, by permission class

| Operation | Declared class | Validation cases (hand-authored) | Default MCP visibility |
| --- | --- | ---: | --- |
| `sqlite3.version` | read | 1 | visible |
| `sqlite3.list_tables` | read | 1 | visible |
| `sqlite3.table_info` | read | 1 | visible |
| `sqlite3.query` | read | 8 | visible |
| `sqlite3.execute` | write | 3 (includes an approval-required error case) | hidden until grant + approval |
| `sqlite3.schema_change` | schema | 2 | hidden until grant + approval |
| `sqlite3.destructive` | destructive | 1 (approval-required error case in the profile; grant/approval success is covered in `tests/integration/mcp-sqlite3.test.ts`) | hidden until grant + approval |

Default MCP tool list by class: read 4, write 0, schema 0, destructive 0, others 0.

The 7 operations are a *designed, hand-written subset* of what a person might eventually expose. They are **not** a claim that sqlite3 has only 7 capabilities, and they are **not** an independent ground-truth labeling of all 103 interface elements. Phase I ground truth must be built separately (see [experiment-design.md](experiment-design.md)).

## jq (1.7, `e8fe322` and `main`)

| Layer | Count | Evidence |
| --- | ---: | --- |
| Discovered interface elements (parsed options) | **28** | `parseHelpOptions` on `jq --help` |
| Unparsed dash-leading help lines | **2** of 30 | `--slurpfile name file` (RE-2: one space before the description), `--` (end-of-options) |
| Candidate operations | n/a (0 artifacts) | Stage not implemented |
| Generated operations | **0** | |
| Manually implemented operations | **4** | `adapters/jq/src/index.ts` |
| Validated capabilities | **4** | 16/16 cases passed; all 4 `verified` |
| Exposed MCP tools (default least privilege) | **3** | `read` only |

| Operation | Declared class | Validation cases | Default MCP visibility |
| --- | --- | ---: | --- |
| `jq.version` | read | 1 | visible |
| `jq.eval` | read | 9 | visible |
| `jq.validate_json` | read | 2 | visible |
| `jq.eval_to_artifact` | write | 3 | hidden until grant + approval |

Default MCP tool list by class: read 3, write 0, others 0.

jq has no equivalent of sqlite3's 63 dot commands in this inspection path. Its discovered-interface count in the current CLI-help probe is the 28 parsed options, not a 28+N figure.

## Corrections to earlier wording

| Earlier wording | Correction |
| --- | --- |
| "40 SQLite options automatically discovered" as if complete | 40 are *parsed* options. 43 dash-leading help lines exist; 3 are not parsed. Discovery coverage of dash-leading help lines is 40/43 (≈ 93.0%). If `--` is excluded as a delimiter rather than an option, 40/42 (≈ 95.2%). |
| "63 dot commands automatically discovered" | Confirmed: 63 unique names from the full `.help` output. |
| "103 discovered items" used interchangeably with capabilities | Forbidden. 103 are interface elements only. |
| "4 operations synthesized" (engineering journal, 2026-11-26) | The engine *instantiated* 4 *hand-written* jq operations after the flag gate (`packages/engine/src/synthesize.ts`). That is not automatic generation. Generated operations = 0. |
| "67 total tests currently passing" as a sqlite result | 67 tests / 14 files is the **full suite** at `e8fe322`. On `main` (jq only) the suite is 46 tests. |
| Treating all offered operations as "generated" because they were "offered after the flag gate" | Offering 7 of 7 means every `requiresOptions` flag was present in the parsed help. The operations themselves were hand-written. |

## What Phase I must count separately

Experiments and the Project Pitch will report at least six numbers per target, never collapsed into one:

1. Discovered interface elements (with parser-coverage denominator).
2. Candidate operations proposed by a generator (0 today).
3. Generated operations that survive human-free validation.
4. Manually implemented operations (the control condition).
5. Validated capabilities, with the case results attached.
6. Exposed MCP tools, broken down by permission class and by policy (default vs granted).

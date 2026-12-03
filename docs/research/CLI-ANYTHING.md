# CLI-Anything (HKUDS)

Status: **Verified identity**, methodology and repository structure reviewed.

## 1. Identity

| Field | Value |
| --- | --- |
| Repository | `https://github.com/HKUDS/CLI-Anything` (owner `HKUDS`, GitHub *Organization*; HKU Data Intelligence Lab) |
| Created / last push | 2026-03-08 / 2026-11-20 |
| Commit reviewed | `34f519533bc175d2fe287ab8316b0dd99bb9cc43` (2026-09-22) |
| Latest release | `v0.4.0` (2026-06-25) |
| License | **Apache-2.0** (root `LICENSE`, `cli-anything-plugin/LICENSE`) |
| Paper | "CLI-Anything: Towards Agent-Native Computer Use", arXiv:2606.03854 (per `CITATION.cff`) |
| Hub | `https://clianything.cc/`, `registry.json` (79 CLIs listed), `cli-hub` Python package |

## 2. What it is

A **methodology plus agent plugin** that instructs a coding agent (Claude Code, Codex, Cursor, Pi, …) to turn an
application's *source code* into a stateful, agent-usable Python CLI ("agent harness"). The central artifact is
`cli-anything-plugin/HARNESS.md`, a 7-phase SOP:

1. Codebase analysis — find the backend engine, map GUI actions to API calls, data model, existing CLIs, undo system.
2. CLI architecture design — REPL + subcommands, command groups, state model, `--json` output.
3. Implementation — data layer, probe/info commands, mutation commands, `utils/<software>_backend.py` that invokes the real software via `subprocess.run()`.
4–6. Test planning, implementation and documentation (`TEST.md`): unit tests, real-file E2E tests, subprocess tests of the installed command.
6.5. `SKILL.md` generation (`skill_generator.py` extracts Click metadata).
7. PyPI-style packaging (`pip install -e .` → `cli-anything-<software>` on PATH).

Generated harnesses live in per-app directories (`gimp/agent-harness/cli_anything/gimp/…`, ~67 apps with `setup.py`),
built on Click + prompt-toolkit, under a `cli_anything.*` namespace package.

## 3. Strengths CAPFORGE adopts

- **"Use the real software — don't reimplement it."** E2E tests must invoke the real application and verify real outputs (magic bytes, structure), not just exit codes. CAPFORGE validation cases run against the real binary and promote `inferred → verified` only on pass.
- **Introspection first** (`info`, `list`, `status`) before mutation; **fail loudly** with actionable errors; **JSON output** for agents.
- **Backend module per application** isolating process invocation.
- **Explicit registry** of generated CLIs with install command, entry point and category.
- Security notes in `SECURITY.md`: allowlist validation of subprocess arguments, escaping for embedded scripting languages, path normalization.

## 4. Limitations CAPFORGE addresses

| CLI-Anything | Consequence | CAPFORGE approach |
| --- | --- | --- |
| Harness = agent-written Python code per app | Quality varies per generation; code must be reviewed; executes with user privileges | Declarative **operation specs** interpreted by one reviewed runtime; generated artifacts are data, not code |
| Requires source code (software names alone rejected) | Closed-source/binary targets out of scope | Multiple intake kinds; inspection from shipped artifacts (`--help`, later REA) |
| Interface = CLI (+ SKILL.md); MCP is a *backend* pattern, not an output | Agents shell out to a CLI | One capability spec → MCP natively (and later CLI/SDK/REST) from the same implementation |
| No permission model in the generated CLI | Destructive operations indistinguishable from reads | Permission classes, approval gates, deny-by-default policy |
| No audit trail, no integrity pin of the target | Hard to attribute or reproduce | Hash-chained audit, executable sha256 pin, package checksums |
| No portable package format beyond pip packages | Distribution = Python packaging | Capability Package with manifest, schemas, validation report, checksums |

## 5. License observations

- Repository is Apache-2.0, but **51 of 67** generated `*/agent-harness/setup.py` files declare the classifier `License :: OSI Approved :: MIT License`. The repository-level Apache-2.0 license file governs, but the inconsistency means any reuse of individual harnesses should be checked file by file. **CAPFORGE does not copy CLI-Anything code**; we adopt methodology (ideas are not copyrightable) and cite the project and paper.
- Generated harnesses wrap applications with their own licenses (GIMP GPL-3.0+, Blender GPL-2.0+, LibreOffice MPL-2.0, …). Invoking a GPL program as a separate process does not by itself make the caller a derivative work, but redistributing bundles that include those programs carries their obligations. CAPFORGE packages reference targets by identity/hash; they never embed target binaries.

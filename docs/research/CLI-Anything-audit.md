# CLI-Anything (HKUDS) — Technical Audit

**Status:** Research (Phase 0) · **Date checked:** 2026-11-26 · **Repo:** https://github.com/HKUDS/CLI-Anything

## 1. Identity
| Item | Finding |
|---|---|
| Owner | `HKUDS` — GitHub **organization** (org profile name: "Data Intelligence Lab@HKU", location Hong Kong) |
| Description | "CLI-Anything: Making ALL Software Agent-Native" |
| License | **Apache-2.0** (top-level LICENSE) |
| Primary language | Python |
| Created | 2026-03-08 (GitHub API) |
| Paper | Yang, Fan, Huang, *"CLI-Anything: Towards Agent-Native Computer Use"*, arXiv:2606.03854 (2026) — https://arxiv.org/abs/2606.03854 (title confirmed on arXiv page) |
| Hub | CLI-Hub, https://clianything.cc / https://hkuds.github.io/CLI-Anything/ ; `pip install cli-anything-hub` then `cli-hub install <name>` |

## 2. What it actually is
CLI-Anything is **a methodology plus agent plugins**, not a standalone compiler. The core artifact is `cli-anything-plugin/HARNESS.md`, a standard operating procedure that a **coding agent** (Claude Code, OpenCode, Codex, Cursor, Pi, etc.) follows to *write* a CLI harness for a target application. Slash commands (`/cli-anything <path-or-repo>`, `:refine`, `:test`, `:validate`, `:list`) drive the agent.

### The 7-phase pipeline (from HARNESS.md and README)
1. **Codebase analysis** — identify the backend engine, map GUI actions to API calls, identify the data model, find existing CLIs, catalogue the undo/command system.
2. **CLI architecture design** — interaction model (stateful REPL + subcommands), command groups, state model (JSON session files), output format (`--json` for agents).
3. **Implementation** — data layer first, probe/info commands, mutation commands, a `utils/<software>_backend.py` that locates and invokes the **real** software (`shutil.which`, `subprocess.run`), rendering/export, session management with file locking, a shared REPL skin (`repl_skin.py`).
4. **Test planning** (`TEST.md`) before code.
5. **Test implementation** — unit tests with synthetic data; E2E tests that **must invoke the real software** and verify outputs (magic bytes, ZIP/OOXML structure, pixel/audio analysis); CLI subprocess tests against the installed command. "No graceful degradation — if the software isn't installed, tests fail, not skip."
6. **Documentation**, including `SKILL.md` generation so agents can discover the CLI.
7. **Packaging/publishing** under a `cli_anything.*` namespace (`cli-anything-<software>` entry points; PyPI-style).

### Output artifact
Each harness lives at `<app>/agent-harness/` as a Python package (Click-based CLI, REPL default when no subcommand). At audit time the repo had **69 `*/agent-harness` directories** and `registry.json` listed **79 CLI entries** (some registered harnesses live in external repos via `public_registry.json`). Targets span creative tools (GIMP, Blender, Inkscape, Audacity, Kdenlive, Shotcut, Krita, OBS), office (LibreOffice), knowledge tools (Zotero, Joplin, Obsidian), dev/infra (AdGuardHome, WireMock, pm2, n8n, Ollama, ComfyUI), GPU/debug tools (RenderDoc, LLDB, Nsight Graphics) and SaaS APIs (Zoom, Mailchimp, NotebookLM).

### Reported testing
The README publishes a per-harness test summary (e.g., "TOTAL 2,464 passed") across ~30 harnesses with unit and E2E counts. These are **self-reported by the project**; CAPFORGE has not reproduced them.

## 3. Strengths CAPFORGE should learn from
1. **"Authentic software integration" rule** — harnesses must call the real application/back-end; tests fail if the backend is absent. This directly matches the CAPFORGE mandate ("Do not generate superficial command wrappers").
2. **Probe-before-mutate** command design and explicit **state model** (session files, undo/redo).
3. **Test plan before test code**, and **output verification beyond exit codes** (format magic bytes, structural checks).
4. **Agent-discoverable documentation** (`SKILL.md`, `--help`, `--json`).
5. **Registry/hub** with install commands — evidence that a distribution layer is valued.

## 4. Limitations relative to CAPFORGE's goals
| Limitation | Implication |
|---|---|
| Harness generation is performed by an LLM coding agent following prose instructions; quality depends on the agent and the reviewer. There is no machine-checkable intermediate representation of the operations. | CAPFORGE's Capability Specification aims to make operations, schemas, side effects and permissions explicit and machine-validated. |
| Interface is CLI-first; MCP appears only in specific harnesses (e.g., an ArcGIS Pro MCP bridge, a browser harness using DOMShell MCP). | CAPFORGE treats MCP as a first-class output generated from the same spec. |
| No uniform permission/side-effect classification across harnesses (individual harnesses add guards, e.g., Rekordbox "backup-required forced writes"). | CAPFORGE should standardize `read/write/execute/network/admin/destructive` classes. |
| Execution happens with the user's host permissions (`subprocess.run`), no sandbox by default. | CAPFORGE's Engine must sandbox by default. |
| Python-only packaging conventions. | CAPFORGE is evaluating TypeScript for the core; harness adapters may be polyglot behind a process/RPC boundary. |
| Per-harness licensing of wrapped applications varies (GPL apps like GIMP/Inkscape; commercial apps like ArcGIS Pro). | Wrapping via subprocess generally avoids linking concerns, but each target needs review. |

## 5. Recommended integration posture
- **Do not clone the implementation.** Adopt the *methodology principles* (authentic backend, probe/mutate split, real E2E verification, discoverable docs) as CAPFORGE harness-quality gates.
- **Interop path:** a CAPFORGE "CLI-Anything import adapter" could read an existing harness's `--help`/`--json` surface and `SKILL.md` to draft a Capability Specification, which then must pass CAPFORGE validation. This is **proposed**, not implemented.
- **Licence:** Apache-2.0 is compatible with Apache-2.0 or MIT CAPFORGE components; preserve NOTICE/attribution if any file is reused.

## Sources (opened 2026-11-26)
- https://github.com/HKUDS/CLI-Anything (README, `cli-anything-plugin/HARNESS.md`, `CITATION.cff`, `registry.json`, LICENSE)
- https://api.github.com/repos/HKUDS/CLI-Anything
- https://arxiv.org/abs/2606.03854
- https://clianything.cc

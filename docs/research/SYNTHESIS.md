# Synthesis: what CAPFORGE takes from REA, CLI-Anything and MCP

| Concern | REA | CLI-Anything | CAPFORGE decision |
| --- | --- | --- | --- |
| Primary question | "How does this software work?" | "How can an agent operate this software?" | Both, joined by a shared IR: discovery produces evidence; evidence backs operations |
| Input | Shipped artifacts (binaries, packages, sites) | Source code (path or repo URL) | Any intake kind (v0.1: local CLI); analysis method chosen per kind |
| Output | Evidence records via MCP/CLI | Per-app Python CLI + SKILL.md | **Capability Package**: spec + schemas + validation + permissions, served natively over MCP |
| Truthfulness | observed / derived / inferred / unknown, coverage, limitations | "Use the real software"; real E2E tests | Evidence kinds + discovery status (`verified`/`inferred`/`inaccessible`/`unsupported`); verified only after validation against the real target |
| Execution | Read-only analysis | Generated code runs commands with user privileges | One reviewed harness runtime; declarative argv; sandbox; permission classes; approvals; audit |
| Protocol | MCP-first, shared CLI | CLI-first, MCP as a backend pattern | Protocol-independent capability implementation; MCP is first-class, other surfaces reuse the same harness |
| Extensibility | Provider adapters (Ghidra, IDA, …) | Methodology + per-app directories | Adapter profiles (targets) and engine providers (analysis) as separate extension points |

## Rejected

- Copying either project's code (licensing hygiene, independent identity; neither offers a library API we need today).
- Agent-generated executable harness code as the primary artifact (unreviewable at scale, unsafe by default).
- Wrapping CLIs as raw "run this command line" MCP tools (mandate §3.E: MCP must not be a shell translation layer).
- Microservices at this stage (mandate §4) — single deployable with three in-process planes.

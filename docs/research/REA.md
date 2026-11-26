# REA — Reverse Engineer Anything

Status: **Verified identity (owner-confirmed 2026-11-26)**, architecture reviewed at the documentation/structure level (not a full code audit).

## 1. Provenance verification (mandate §2: "verify the correct REA project URL and ownership")

| Check | Result |
| --- | --- |
| URL supplied in the mandate | `https://github.com/anthropics/rea` |
| Does it exist? | **No.** `GET /repos/anthropics/rea` returned **HTTP 404** on 2026-11-26. No repository named `rea` (or containing "reverse") appears in the `anthropics` organization's public repository list. |
| Official REA repository | **`https://github.com/morluto/rea`** — owner `morluto` (GitHub *User* account), created 2026-04-14, default branch `main`, license **MIT**, language TypeScript, homepage `https://rea.tools`. |
| How identity was established | (1) The project README states: *"Get REA from morluto/rea, rea.tools, or the rea-agents npm package … A similar repository name or copied README does not establish that a download is official."* (2) `rea.tools` and `reverseengineeringanything.com/github/` both point to `morluto/rea`. (3) npm package `rea-agents` (MIT, v6.10.1) is the package referenced by the repo's `server.json` (MCP registry entry `io.github.morluto/rea`). (4) The repo's MCP registry manifest `server.json` declares `repository.url = https://github.com/morluto/rea`. |
| Commit reviewed | `14b4d1f7ad8ede0c4c8e162e6ab55e2a09e2a6e0` (2026-11-26T22:37:31Z); latest release tag `rea-agents-6.10.1` (2026-11-20). |
| Look-alikes observed (NOT the project) | `NabilRFG12/Reverse-Engineer-anything` (identical description, MIT), `testarossa05/Reverse-Engineering-Anything`, `mytechnotalent/rea` (different "rea" framework), `aicodeking/leanrea` (re-implementation as a skill), many "awesome-REA" lists and prompt packs. These must not be used as dependencies or sources. |

**Conclusion:** the intended project is `morluto/rea`. The `anthropics/rea` URL in the mandate does not resolve and was an
error. **Confirmed by the owner (Matthew Marinelli, MetaMatrix Labs) on 2026-11-26.** REA is an independent third-party MIT
project with no affiliation to MetaMatrix Labs or Anthropic.

## 2. What REA is

REA is a local-only reverse-engineering toolkit exposed through **one MCP server and a CLI that share workflows**.
An agent asks a question about a shipped artifact (native binary, JavaScript/Electron app, .NET assembly, Android app,
firmware image, website, recorded runtime/network activity) and REA returns **Evidence** records: structured findings
with provenance, coverage and explicit limitations.

- Distribution: npm `rea-agents` (`npx rea-agents setup` registers the MCP server with an agent; `rea` CLI).
- Runtime: Node.js `^22.23.4 || ^24.22.1 || >=26.12.1`, ESM TypeScript.
- MCP: built on the official MCP TypeScript SDK **v2** split packages (`@modelcontextprotocol/server`, `@modelcontextprotocol/client` 2.4.0), stdio by default with an opt-in HTTP listener.
- Native analysis is delegated to **bring-your-own providers**: Hopper, Ghidra, IDA, Kuna, plus tools such as rizin, gdb, Frida, apktool, jadx/JEB (directory names under `src/`). Static JavaScript analysis needs no external engine.
- Breadth: `src/` contains ~85 top-level modules (adb, android, apkSignature, dotnet, electron, firmware, ghidra, ida, il2cpp, javascript, pcap, python, rust, uefi, wasm, windows, …); `docs/` has per-format references (ELF notes, PE imports, Mach-O, UF2, Godot PCK, UnityFS, GGUF/safetensors, …).
- Newer scope: "AgentEnv" bundles — building RL/agent environments from web apps and Linux desktop apps.

## 3. Architecture patterns worth noting

From `AGENTS.md`, `docs/reference/mcp-contracts.md`, `docs/development/tool-design.md`:

1. **Layering**: dependencies flow inward — domain semantics & contracts → provider adapters → shared application workflows → CLI/MCP adapters. Protocol code stays out of the domain. *(CAPFORGE adopts this: spec → engine → bridge.)*
2. **Evidence model**: every result distinguishes *observations, derivations, inferences and unknowns*; results carry `evidence_id`, `normalized_result`, `raw_result`, coverage and limitations; Evidence can be retained in session bundles and re-used across tools/sessions. "Missing findings do not establish absence."
3. **Fail-closed integration**: unresolved identity/applicability remains *unknown* rather than absent; tagged error algebra with `Result` types at boundaries.
4. **Shared CLI/MCP workflows**: one implementation, two adapters — the same principle CAPFORGE mandates ("generated MCP tools invoke shared capability implementations directly").
5. **Schema discipline**: validate advertised JSON Schemas *after* SDK conversion against real clients; compact input-schema profiles and "hot/cold" catalog discovery to save agent tokens.
6. **Safety posture**: read-only analysis (IDA databases never saved; Ghidra uses ephemeral databases and does not modify bytes); setup is additive and idempotent with backups; installers never install unrelated software; untrusted target content is treated as data.

## 4. Limitations relevant to CAPFORGE

- REA **explains** software; it does not produce **operational harnesses** that let an agent *operate* the software, nor a portable capability package. That gap is exactly CAPFORGE's harness/compiler layer.
- Deep native analysis depends on third-party engines with their own licenses (IDA and Hopper are commercial; Ghidra is Apache-2.0). CAPFORGE cannot bundle those.
- Independent testing (systemdesign.academy write-up, 2026) found REA's Evidence accurate where present but incomplete (e.g., missed reply senders in an Electron IPC map) — reinforcing that CAPFORGE must carry REA's *coverage/unknowns* fields forward, not just positive findings.
- Very large surface and fast release cadence (6.x by Nov 2026) → integrate through its **public MCP/CLI contract**, pinned by version, never by importing internals.

## 5. License

- REA source: **MIT** (`LICENSE`). Compatible with Apache-2.0 for use as an external tool or dependency.
- `THIRD_PARTY_NOTICES.md` documents bundled components with other terms, including **GPLv3 + GCC Runtime Library Exception** for the MinGW-built Windows native addon, BSD-3-Clause website assets, Apache-2.0 runtime deps. CAPFORGE does **not** vendor REA; if it ever redistributes REA binaries, those notices must be preserved.
- `DISCLAIMER.md` places responsibility for lawful use on the user (authorization, licensing, jurisdiction) — CAPFORGE's analysis-vs-operation separation and authorization records must reflect the same expectation.

## 6. Integration plan (Planned, Phase 2)

`engines/rea` provider: CAPFORGE launches `rea-agents@<pinned>` as an **external MCP server** (stdio) inside the CAPFORGE
sandbox, calls its inspection tools, and maps REA Evidence → CAPFORGE `Evidence` (`kind` mapping: observation →
`observed`, derivation → `derived`, inference → `inferred`, unknown → `UnexposedFeature{status: inaccessible}`),
preserving REA `evidence_id` in provenance. This also exercises CAPFORGE's planned MCP client/broker. No REA code is copied.

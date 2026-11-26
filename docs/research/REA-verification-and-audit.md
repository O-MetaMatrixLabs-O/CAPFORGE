# REA ("Reverse Engineer Anything") — Source Verification and Technical Audit

**Status:** Research (Phase 0) · **Date checked:** 2026-11-26 (America/Chicago) · **Author:** CAPFORGE research workstream

---

## 1. Verification result (read this first)

| Question | Finding | Evidence |
|---|---|---|
| Does `https://github.com/anthropics/rea` exist? | **No.** The URL returns HTTP 404 on both the web and the GitHub REST API (`GET /repos/anthropics/rea` → 404). The `anthropics` organization's public repository list (checked 2026-11-26) contains no repository named `rea`. | `curl` of https://github.com/anthropics/rea and https://api.github.com/repos/anthropics/rea, 2026-11-26 |
| What is the actual "Reverse Engineer Anything" project? | **`morluto/rea`** — "REA: Reverse Engineer Anything. One MCP for reverse engineering across binaries, applications, and runtime behavior." | https://github.com/morluto/rea |
| Who owns it? | GitHub **user** account `morluto` (account type `User`, not an organization; not affiliated with Anthropic on any evidence found). The npm package `rea-agents` lists `morluto` as its sole maintainer. LICENSE reads "Copyright (c) 2026 morluto". | GitHub API `/users/morluto`; https://registry.npmjs.org/rea-agents; LICENSE file |
| Official distribution channels | Per the project's own README: the `morluto/rea` repository, https://rea.tools, and the npm package `rea-agents`. The README explicitly warns: *"A similar repository name or copied README does not establish that a download is official."* | README (IMPORTANT callout) |
| Registry identity | MCP registry name `io.github.morluto/rea` (from `server.json` and `package.json` `mcpName`). | `server.json` in repo |
| License | **MIT** (SPDX `MIT`). | LICENSE; GitHub API |

**Conclusion:** The URL pasted in the mandate (`github.com/anthropics/rea`) does not resolve to any project. The project matching the name and description "Reverse Engineer Anything" is `morluto/rea`. CAPFORGE documentation should reference `https://github.com/morluto/rea` and treat it as an independent third-party MIT project. **Owner confirmation received 2026-11-26:** Matthew confirmed `morluto/rea` is the intended REA.

### Caveats on popularity signals
The GitHub API reported unusually high star/fork counts for `morluto/rea` on 2026-11-26 (hundreds of thousands of stars on a repository created 2026-04-14), and npm reported ~1.68M downloads of `rea-agents` for 2026-10-27..2026-11-25. These figures are recorded for completeness only. **CAPFORGE should not cite them as evidence of quality or adoption**; star counts can be inflated and download counts include CI/automation.

---

## 2. What REA is (from primary sources)

Source: README, `package.json`, `docs/reference/*`, `DISCLAIMER.md`, `SECURITY.md` in a shallow clone of `morluto/rea` at version 6.10.1 (2026-11-26).

- **Form factor:** A single Node.js/TypeScript package (`rea-agents`, v6.10.1) providing **both an MCP server and a CLI** (`rea`). The README states "The CLI uses the same workflows" as MCP.
- **Runtime requirements:** Node `^22.23.4 || ^24.22.1 || >=26.12.1` (from `engines`).
- **MCP implementation:** depends on the official split MCP TypeScript SDK v2 packages `@modelcontextprotocol/server` and `@modelcontextprotocol/client` at 2.4.0. Default registration uses a dedicated **stdio** process; an **opt-in HTTP MCP** transport exists but per its README "uses plain HTTP without TLS or client authentication and shares provider/active-target state across protocol sessions."
- **Setup:** `npx rea-agents setup` registers REA's MCP connection with a chosen agent client and installs an "investigation skill" (agent instructions), backing up existing configuration.
- **Analysis providers (pluggable engines):** Deep native analysis delegates to **Hopper, Ghidra, IDA or Kuna** (user-installed; setup can optionally install Hopper with approval). Static JavaScript/Electron and .NET inspection run without a native engine. The package ships bridges for Ghidra (Java), IDA/Hex-Rays (Python), Cutter, JADX (Android), mitmproxy capture, LLDB tracing, and macOS native UI inspection (`bridge/` directory listed in `package.json` `files`).
- **Supported targets (per `docs/reference/supported-targets.md`):** native binaries, JavaScript/Electron apps and ASAR archives, websites, .NET assemblies, Android apps, firmware (UEFI/NVAR bundled; Binwalk/Unblob external on Linux), recorded packet captures (TShark), logic-signal recordings (sigrok), packages/resources (plists, Apple bundles), process behavior capture (PTY on Linux/macOS), PyInstaller executables, Deno-compiled binaries, and many container/format readers (the `docs/` folder lists ~70 format guides: PE imports/certificates, ELF notes, Rust binaries, Godot PCK, UnityFS, IL2CPP metadata, etc.).
- **Evidence model (most relevant to CAPFORGE):** Evidence-producing tools return a canonical **Evidence record** in both text and `structuredContent` (`normalized_result`, `evidence_id`, optional `raw_result`, required `analysis_profile`). Records are retained in a session bundle, can be exported, compared (`compare_functions`, `compare_artifacts`), and are integrity-checked (`evidence_integrity_mismatch` errors for missing/mismatched references). The README states results "include the evidence and limitations behind each conclusion", and its documentation stresses that missing findings do not establish absence.
- **"Agent environments":** REA can build local environments ("AgentEnv bundles") from a recorded web session or a Linux desktop app so an agent can practise a task and check its result (README "Build RL environments").
- **Engineering hygiene signals visible in repo:** Vitest configs (including separate reverse-tools and semantics suites), Stryker mutation-testing configs, knip (dead-code) configs, release-please, THIRD_PARTY_NOTICES.md and a `licenses/` directory, a written threat model in the README.

## 3. REA's stated threat model (summary)
From the README "Threat model" section:
- **Trusted:** the OS account running REA, the agent host selecting operations, configured analysis providers and their extensions.
- **Untrusted:** target binaries, archives, source, captures, web pages, and returned target content; "Selecting an input for static inspection does not authorize commands embedded in that input."
- **Operation-specific effects:** static inspection parses data and may launch an analysis engine; runtime/debugger/instrumentation/browser/desktop workflows can deliberately execute code, attach to processes, make network requests, and write files.
- The MCP **host** is responsible for enforcing user tool permissions and approvals.

`DISCLAIMER.md` limits intended use to lawful analysis (security research, malware analysis, interoperability, preservation, auditing software you own or are authorized to examine) and explicitly excludes DRM/licence-check circumvention, cheats, auth bypass, and copying proprietary code.

## 4. Strengths CAPFORGE should learn from
1. **Evidence-first outputs** with stable identities, provenance, explicit unknowns and integrity checks — directly maps to CAPFORGE's "verified / inferred / inaccessible / unsupported" classification requirement.
2. **Provider abstraction**: heavy engines (Ghidra, IDA, Hopper) are external providers behind adapters, not vendored. This is the right model for CAPFORGE's "extensible engine interface".
3. **One implementation, two front-ends (MCP + CLI)** — the same pattern CAPFORGE needs for multi-interface distribution.
4. **Separation of static analysis from runtime interaction** in both docs and threat model — matches CAPFORGE's "analyzing vs. interacting" distinction.
5. **Explicit responsible-use policy**.

## 5. Limitations / gaps relative to CAPFORGE's goals
| Gap | Why it matters for CAPFORGE |
|---|---|
| REA's output is *understanding* (evidence, pseudocode, module graphs), not *operational capabilities*. It does not, per its docs, compile a portable, typed operation contract that another runtime can execute. | CAPFORGE's Capability Specification + Compiler would sit downstream of tools like REA. |
| Opt-in HTTP transport is unauthenticated, no TLS, shared state across sessions (self-documented). | CAPFORGE's Bridge must not inherit this model; hosted/multi-user use needs OAuth-based MCP authorization and per-principal isolation. |
| Authorization/approval is delegated to the MCP host. | CAPFORGE intends capability-level authorization inside its own execution plane, not only in the client. |
| Native deep analysis depends on third-party engines with their own licences (IDA and Hopper are commercial). | CAPFORGE must not assume these are available; licence posture differs per provider. |
| Very fast release cadence (v6.x within ~7 months of repo creation). | Integration should pin versions and consume REA via its MCP/CLI contract, not internal modules. |

## 6. Recommended integration posture
- **Do not fork or vendor REA.** Treat REA as an optional **external analysis provider** that CAPFORGE's Reverse Engineering Engine can call through MCP (client/broker role) or CLI (`--json`), pinned to a version, inside the same sandbox policies applied to any untrusted tool.
- **Map REA Evidence → CAPFORGE provenance records** (keep `evidence_id`, `analysis_profile`, tool version, target digest).
- **Licence:** MIT permits this; retain attribution if any code is copied (none planned).
- **Legal:** carry REA's responsible-use constraints into CAPFORGE's own acceptable-use policy; reverse-engineering legality varies by jurisdiction and target licence.

## Sources (opened 2026-11-26)
- https://github.com/anthropics/rea (HTTP 404)
- https://api.github.com/repos/anthropics/rea (HTTP 404)
- https://github.com/morluto/rea and its README, `package.json`, `server.json`, `LICENSE`, `DISCLAIMER.md`, `docs/reference/supported-targets.md`, `docs/reference/mcp-contracts.md`
- https://rea.tools (HTTP 200)
- https://registry.npmjs.org/rea-agents ; https://api.npmjs.org/downloads/point/last-month/rea-agents

# REA ("Reverse Engineer Anything") — Technical and Licensing Audit

**Subject:** https://github.com/morluto/rea · **Audited release:** `rea-agents` **v6.10.1**, git tag `rea-agents-6.10.1`, **commit `8bb01b514ac766c0c3ecc8f362bd38186eaec9c2`** (tagged 2026-11-20T05:30Z = 2026-11-19 23:30 CST)
**Main-branch HEAD at audit time:** `14b4d1f7ad8ede0c4c8e162e6ab55e2a09e2a6e0` (2026-11-26T22:37Z = 16:37 CST); notes below say when HEAD differs from the tag.
**Date:** 2026-11-26 (America/Chicago) · **Status:** Phase 0 research · **Evidence files:** `research/rea-audit/`

---

## 0. Source verification (resolved)
- The mandate originally referenced `https://github.com/anthropics/rea`. That URL returns HTTP 404 (web and GitHub API), and the `anthropics` organization lists no `rea` repository (checked 2026-11-26).
- The project is **`morluto/rea`**, owned by GitHub **user** `morluto`; MIT licence "Copyright (c) 2026 morluto"; npm package `rea-agents` (sole maintainer `morluto`); MCP registry name `io.github.morluto/rea`; website https://rea.tools.
- **Confirmed by the owner (Matthew Marinelli) on 2026-11-26** as the intended REA. The mandate has been corrected (`research/mandate/CAPFORGE-engineering-mandate.md`).

## 1. Executive summary
| Area | Finding |
|---|---|
| What it is | A large, local-only reverse-engineering toolkit: one TypeScript codebase exposing the **same workflows as an MCP server (263 tools, 6 prompts at v6.10.1) and a CLI**. It delegates deep analysis to external engines (Ghidra, IDA, Hopper, Kuna, Rizin, JADX, GDB, Frida, etc.). |
| Size | 3,008 non-test `.ts` files (~775k lines incl. generated/contract code) and 1,593 `*.test.ts` files under `src/`; 10,559 commits on main; 43 release tags. |
| Architecture quality | Strict inward-dependency layering enforced by a CI check (`verify:module-boundaries`); typed `Result`/tagged-error algebra; canonical Evidence records with provenance and explicit unknowns. Strong engineering discipline. |
| MCP | Official TS SDK v2 split packages `@modelcontextprotocol/server`/`client` **2.3.1** at the tag (main HEAD has moved to 2.4.0). stdio default; opt-in Streamable HTTP bound to 127.0.0.1 by default, **no TLS, no client authentication**. REA is also an **MCP client** of upstream engine bridges (ida-pro-mcp, JEB, jadx-headless-mcp). |
| Library use | **Not supported.** `package.json` has no `main`/`exports`; only `bin` entries (`rea`, `rea-agents`). Internal modules are private. |
| Licence verdict | **REA's own code (MIT) is compatible with CAPFORGE's planned Apache-2.0 core.** Its npm runtime tree is permissive except **openpgp (LGPL-3.0+)** and optional **frida (LGPL-2.0 with wxWindows exception)**. Several delegated engines are **proprietary (IDA/Hex-Rays, Hopper, JEB)** or **GPL (GDB, Unicorn)**. Consuming REA as a separate process over MCP/CLI creates no licence obligation for CAPFORGE beyond not redistributing those components. Not legal advice. |
| Security | Mature self-described threat model; host-permission execution (explicitly "not a general-purpose sandbox or a multi-tenant authorization service"); 42 tools carry `destructiveHint`. `npm audit`: **0 high/critical; 2 moderate (runtime tree, via `frida`→`minimatch`, GHSA-g3hv-75wg-m249), 7 moderate total incl. dev**. |
| Maintenance | Extremely active (4,844 commits in the 30 days before audit; 5 releases between 2026-10-18 and 2026-11-20); one dominant maintainer (6,415 of 10,559 commits by `morluto`). Bus-factor and API-churn risk. |
| **Recommendation** | **Integrate as an external, version-pinned MCP provider behind CAPFORGE's broker, running inside a CAPFORGE sandbox, with an allow-list of read-only tools; adopt its Evidence and provider-port patterns in CAPFORGE's own code.** Do not embed it as a library or fork it. |

## 2. Method
1. `git clone` of https://github.com/morluto/rea; checkout of tag `rea-agents-6.10.1` (commit above).
2. Read: `README.md`, `AGENTS.md`, `CONTRIBUTING.md`, `SECURITY.md`, `DISCLAIMER.md`, `THIRD_PARTY_NOTICES.md`, `docs/architecture/architecture.mermaid`, `docs/reference/mcp-contracts.md`, `docs/getting-started/installation.md`, `src/ports/AnalysisProvider.ts`, `src/recordedMcpCatalog.ts`, `src/main/mcpHttpArguments.ts`, `.gitmodules`.
3. `npm ci --ignore-scripts` at the tag (748 packages; install scripts **not** executed for safety) → licence inventory from every installed `package.json` (`npm ls --all --json --long`), split into runtime (`--omit=dev`) and full trees → `npm audit --json` (runtime and full).
4. Installed the **published** `rea-agents@6.10.1` into an isolated directory (`--ignore-scripts`, throwaway `HOME`), started `rea mcp` over stdio, and enumerated `tools/list`, `prompts/list`, `resources/list` with the official `@modelcontextprotocol/client` 2.4.0. No analysis tool was invoked; no target was opened.
5. Ran a small sample of REA's unit tests (`vitest run src/ports …`): **4 files, 53 tests passed** (sample only; the full suite and type-check were not run).

## 3. Architecture

### 3.1 Layering (from `docs/architecture/architecture.mermaid` and `AGENTS.md`)
Innermost → outermost; an import may only point to the same or an inner layer, enforced by `scripts/lib/module-layers.mjs` + a ratcheting baseline:

`kernel` (dependency-free helpers) → `domain` (semantics: Evidence, errors, targets, profiles) → `contracts` (tool/CLI schemas) → `foundation` → `ports` (interfaces providers implement) → `providers` (shared provider core) → provider folders (`ghidra/`, `ida/`, `hopper/`, `rizin/`, `android/`, `browser/`, `firmware/`, …) → `application` (shared CLI/MCP workflows) → `composition` (typed factories, capability bindings) → adapters (`server/` = MCP, `cli/` = CLI, `bridge/` = in-engine scripts).

Entry points: `scripts/rea.mjs` (dispatcher: `mcp`, `mcp --http`, one-shot CLI), `src/main.ts` (MCP server adapter), `src/cli.ts` (CLI adapter). Provider folders may not import each other except declared exceptions; consumers reach a provider only through declared entry files.

### 3.2 Key interfaces (from `src/ports/AnalysisProvider.ts`)
```ts
interface AnalysisProvider {
  identity(): ProviderIdentity;
  capabilities(): readonly CapabilityDescriptor[];
  resolveAnalysisProfile?(target: BinaryTarget, options?): Promise<Result<AnalysisProfileResolution, AnalysisError>>;
  createClient(target: BinaryTarget, profile?: AnalysisProfileCommitment, context?: AnalysisClientContext): AnalysisClient;
}
interface AnalysisProviderCandidate extends AnalysisProvider {
  inspectAvailability(...): ...;            // bounded host check without starting the engine
  inspectTargetSupport(target: BinaryTarget): ProviderTargetSupport;  // "unknown" | supported | unsupported
}
interface AnalysisOperationPort { execute(operation: AnalysisOperation, ...): ... }   // closed union of tool names
interface AnalysisClient extends AnalysisOperationPort { close(...): ... }
```
`AnalysisExecution` (the provider result) carries `provider`, `result`, `rawResult` (`null` unless distinct), `limitations[]`, `relationshipCoverage`, `referenceCoverageGaps`, `referencesTruncated` (explicitly *absent ≠ complete*), `analysisProfile`, `evidenceId`, `cachePolicy`. A `AnalysisProviderRegistry` sorts deep-analysis candidates and selects **deterministically with no silent fallback**; `SessionProviderRouter`/`BinarySession` bind one immutable deep provider per target.

Other notable owners: `EvidenceLedger` and `Unknown` ownership in `application/investigation/`; `AnalysisSnapshotCache` (snapshots/replay); `CapabilityScope` (resource lifetimes and cleanup retry); `OwnedMcpClient`/`OwnedMcpStdioTransport` (REA supervising child MCP servers).

### 3.3 Design principles worth adopting (quoted/paraphrased from `AGENTS.md`)
- "Distinguish observations, derivations, inferences, and unknowns; preserve Evidence provenance."
- "Unresolved identity or applicability must remain unknown rather than be treated as absent."
- "Parse unknown boundary values and model expected failures with the tagged error algebra and `Result`."
- "Validate advertised JSON Schemas after SDK conversion against their declared dialect and actual clients."
- Fail-closed integration: "Do not integrate capabilities while material scope, authority, side-effect, or required verification questions remain unresolved."
- Token-efficiency first: smallest sufficient answer with provenance; paging; retained Evidence.

These map almost one-to-one onto CAPFORGE's verified/inferred/inaccessible/unsupported classification and CCS evidence fields.

## 4. TypeScript implementation
- **Runtime:** Node `^22.23.4 || ^24.22.1 || >=26.12.1`; ESM (`"type": "module"`); npm 11; Turbo for task orchestration; 244 npm scripts.
- **Validation:** `zod` 4 for domain schemas; `ajv` for advertised JSON Schema checks.
- **Build:** `tsc -p tsconfig.build.json` then build-time recorders that snapshot the MCP catalog and CLI command registry (`record-mcp-catalog.mjs`, `record-cli-commands.mjs`, `RECORDED_MCP_CATALOG_SHA256`) and a runtime bundler. The published package (216 MB unpacked incl. bundled `node_modules`) ships compiled `dist/` plus bridge scripts (Python for Hopper/IDA/Cutter/mitmproxy/LLDB, Java for Ghidra/JADX, Swift for macOS UI).
- **Testing/quality:** Vitest (multiple configs incl. reverse-tools and semantic suites), Stryker mutation testing, knip dead-code checks, CodeQL, 34 GitHub Actions workflows including ~20 `real-*.yml` workflows that exercise real engines (Ghidra on Windows, Hopper, Cutter, browser, packet capture, Termux…), release-please.
- **Module layout (`src/`, abridged):** `domain/`, `contracts/`, `ports/` (49 entries), `providers/`, `application/`, `composition/` (≈55 composition roots: `binary.ts`, `android.ts`, `firmware.ts`, `webRuntime.ts`, …), `server/` (MCP: `createServer.ts`, `ProgressiveToolCatalog.ts`, `externalMutationAdmission.ts`, `http/`), `main/`, `cli/`, and one folder per provider/format (`ghidra`, `ida`, `hopper`, `kuna`, `rizin`, `cutter`, `gdb`, `frida`, `jeb`, `adb`, `apktool`, `android`, `dotnet`, `java`, `electron`, `javascript`, `browser`, `inspector`, `v8`, `wasm`, `evm`, `go`, `rust`, `il2cpp`, `flutter`, `gpu`, `firmware`, `uefi`, `kernel`, `pcap`, `captures`, `signals`, `sqlite`, `python`, `erlang`, `nuget`, `windows`, `desktop`, …).

## 5. MCP infrastructure
| Item | Finding (v6.10.1) |
|---|---|
| SDK | `@modelcontextprotocol/server` 2.3.1, `@modelcontextprotocol/client` 2.3.1 (Apache-2.0). Main HEAD after the release uses 2.4.0. |
| Server identity | `{"name":"rea","version":"6.10.1"}` (observed via `tools/list` session) |
| Capabilities advertised | `tools` (listChanged), `prompts` (listChanged), `completions`. **No `resources` capability.** |
| Tools | **263** (full list: `research/rea-audit/rea-6.10.1-mcp-tools.csv`). Families by prefix: `inspect_*` 81, `list_*` 21, `compare_*` 12, `trace_*` 10, `procedure_*` 7, `start_*` 7, `capture_*` 6, plus open/close session, decompile, xrefs, annotate, ADB, Frida, GDB, Rizin, build-computer tools. |
| Tool annotations | 42 tools `destructiveHint: true`; 141 `openWorldHint: true`; only 9 `readOnlyHint: true` (many `inspect_*` tools are not marked read-only). `outputSchema` was not present in the observed `tools/list` entries; results carry Evidence in `structuredContent`. The repo also keeps a `destructiveTools.baseline.json`. |
| Prompts | 6: `investigate_feature`, `compare_application_versions`, `verify_reconstruction`, `trace_crash`, `audit_residual_unknowns`, `prepare_bounded_process_capture`. |
| Transports | stdio (default; one dedicated process per client registration). Opt-in Streamable HTTP (`rea mcp --http`): listener defaults to **127.0.0.1**, ephemeral port; a non-loopback bind is **refused unless `--allowed-hosts`/`MCP_ALLOWED_HOSTS` is set**. Per SECURITY.md, HTTP "uses plain HTTP without TLS or client authentication and shares provider/active-target state across protocol sessions." |
| Server instructions | Long `instructions` string guiding agents (prefer direct tools, Evidence semantics, `close_binary`, "absence ≠ not present"). |
| Catalog shaping | `ProgressiveToolCatalog` and build-time recorded catalog (`RecordedMcpCatalog`, SHA-256 identity) for deterministic discovery. |
| REA as MCP client | Supervises upstream MCP servers as child processes (`OwnedMcpClient`): **ida-pro-mcp** (IDA), **JEB** MCP, **jadx-headless-mcp** (submodule). This is the same broker pattern CAPFORGE intends. |
| Client setup | `rea setup` writes MCP registrations (with backups, explicit approval) for ~21 clients (Claude Code/Desktop, Codex, Cursor, Gemini CLI, Windsurf, VS Code, OpenCode, Copilot CLI, Grok Build, …). |

**Protocol-version note:** The MCP spec's latest revision is 2026-07-28 (stateless, `server/discover`). REA's stdio session completed a normal `connect` with the 2.4.0 client; which protocol revision was negotiated was not recorded in this audit. CAPFORGE's broker must contract-test this.

## 6. Supported analysis targets and delegated engines

### 6.1 Target classes (README "What you can analyze" + tool catalog)
Native binaries (PE, ELF, Mach-O, DWARF, Go, Rust, Swift/ObjC metadata, kernel modules, Windows shortcuts), JavaScript/Electron apps and ASAR, web pages/bundles/source maps/network captures/Playwright traces, V8 code cache, WebAssembly, .NET/managed assemblies and NuGet, Java/Android (APK, DEX, resources, signatures, JNI), Flutter/Dart AOT, Unity IL2CPP, Erlang BEAM, EVM bytecode, Python `.pyc`/PyInstaller, firmware (UEFI/NVRAM, devicetree, Binwalk/Unblob extraction), packet captures (tshark), logic-signal recordings (sigrok), SQLite, plists/asset catalogs, ML model artifacts, process/desktop/native-UI behaviour capture, Android devices via ADB, and "agent environment" (AgentEnv) bundles from web sessions or Linux desktop apps.

### 6.2 External tools and their licences
Licences below are as recorded in REA's `THIRD_PARTY_NOTICES.md` at the tag unless marked *(upstream, verify)*.

| Tool | Role in REA | Licence | Bundled by REA? |
|---|---|---|---|
| **Ghidra** | Deep native provider (headless, ephemeral DB; Java bridge `ReaGhidraBridge.java`) | Apache-2.0 (+ NOTICE qualifications) | No — bring-your-own |
| **IDA Pro / Hex-Rays** | Deep native provider via **ida-pro-mcp** (MIT bridge) | **Proprietary EULA** | No |
| **Hopper Disassembler** | Deep native provider (Python bridge in Hopper) | **Proprietary** (Cryptic Apps) | No; `setup` can install vendor build with approval |
| **Kuna** | Deep native provider | Apache-2.0 | No |
| **JEB** | Android/decompiler via MCP | **Proprietary** (PNF Software) | No |
| JADX + jadx-headless-mcp | Android decompilation | Apache-2.0 / Apache-2.0 | Submodule source pin; not in npm package |
| Apktool, ADB | Android resources / devices | Apache-2.0 | No |
| Rizin / Cutter | Static profile + debugger sessions | LGPL-3.0 *(rizin, upstream)* / GPL-3.0 *(Cutter, upstream, verify)* | No |
| GNU GDB | Debugger sessions (GDB/MI) | GPL-3.0-or-later | No |
| LLDB/LLVM | Tracing (macOS) | Apache-2.0 with LLVM exceptions | No |
| pwntools / pwndbg / Unicorn | Offline ELF/core helpers | MIT (GPL/BSD component notes) / MIT / GPL-2.0 | No (BYO) |
| Frida | Dynamic instrumentation (optional npm dep) | LGPL-2.0 WITH wxWindows-exception-3.1 | Optional npm dependency |
| Binwalk / Unblob | Firmware extraction | MIT / MIT | No |
| WABT | Wasm | Apache-2.0 | No (caller-supplied) |
| Wakaru | JS deobfuscation | Apache-2.0 | Submodule pin |
| mitmproxy | Traffic capture | MIT | No |
| tshark/Wireshark, sigrok-cli, GNU objdump | Captures, signals, disassembly | GPL family *(upstream, verify)* | No |
| ILSpy/ICSharpCode.Decompiler | .NET | MIT | — |
| evmole | EVM interface recovery | MIT | npm dependency |
| Windows native addon | Compiled with MinGW-w64; statically links GCC runtime | GPLv3 + GCC Runtime Library Exception (notices preserved) | Shipped in package |

## 7. Dependency tree and licences (tag `rea-agents-6.10.1`)
- Full tree installed: **627 packages** (748 incl. optional platform stubs). Runtime tree (`--omit=dev`): **153 installed packages**.
- Runtime licence distribution: MIT 113 · ISC 12 · Apache-2.0 10 · BSD-3-Clause 6 · BSD-2-Clause 1 · BlueOak-1.0.0 1 · dual/compound permissive 6 · **LGPL-3.0+ 1 (openpgp)** · **LGPL-2.0 WITH wxWindows exception 1 (frida, optional)** · UNKNOWN entries are uninstalled platform-specific optional packages, plus `commander@2.0.0` (nested under `lzma-purejs`), whose package.json lacks a licence field but whose README states MIT.
- Full inventories: `research/rea-audit/rea-6.10.1-npm-licenses-prod.csv`, `…-all.csv`. REA itself publishes `licenses/npm-dependencies.txt` and runtime notices.

### 7.1 Direct runtime dependencies
| Package | Pinned version | Licence (from installed package.json) | Kind |
|---|---|---|---|
| `@babel/parser` | 8.0.4 | MIT | runtime |
| `@babel/types` | 8.0.4 | MIT | runtime |
| `@bufbuild/protobuf` | 2.16.0 | (Apache-2.0 AND BSD-3-Clause) | runtime |
| `@clack/prompts` | 1.7.0 | MIT | runtime |
| `@jridgewell/trace-mapping` | 0.3.31 | MIT | runtime |
| `@lydell/node-pty` | 1.1.0 | MIT | runtime |
| `@modelcontextprotocol/client` | 2.3.1 | Apache-2.0 | runtime |
| `@modelcontextprotocol/server` | 2.3.1 | Apache-2.0 | runtime |
| `@msgpack/msgpack` | 3.1.3 | ISC | runtime |
| `@toon-format/toon` | 2.3.1 | MIT | runtime |
| `@xmldom/xmldom` | 0.9.12 | MIT | runtime |
| `@xterm/addon-serialize` | 0.14.0 | MIT | runtime |
| `@xterm/headless` | 6.0.0 | MIT | runtime |
| `@zip.js/zip.js` | 2.15.0 | BSD-3-Clause | runtime |
| `ajv` | 8.20.0 | MIT | runtime |
| `ajv-formats` | 3.0.1 | MIT | runtime |
| `canonicalize` | 3.0.0 | Apache-2.0 | runtime |
| `cborg` | 6.1.3 | Apache-2.0 | runtime |
| `cross-spawn` | 7.0.6 | MIT | runtime |
| `diff` | 9.0.0 | BSD-3-Clause | runtime |
| `evmole` | 0.9.3 | MIT | runtime |
| `graphql` | 17.1.0 | MIT | runtime |
| `har-schema` | 2.0.0 | ISC | runtime |
| `ignore` | 7.0.6 | MIT | runtime |
| `isomorphic-git` | 1.38.7 | MIT | runtime |
| `jsonc-parser` | 3.3.1 | MIT | runtime |
| `lossless-json` | 4.3.1 | MIT | runtime |
| `lzma-purejs` | 0.9.3 | BSD | runtime |
| `openpgp` | 6.3.2 | LGPL-3.0+ | runtime |
| `parse5` | 8.0.1 | MIT | runtime |
| `pino` | 10.4.0 | MIT | runtime |
| `playwright-core` | 1.64.1 | Apache-2.0 | runtime |
| `plist` | 5.0.0 | MIT | runtime |
| `saxes` | 6.0.0 | ISC | runtime |
| `semver` | 7.8.5 | ISC | runtime |
| `smol-toml` | 1.9.0 | BSD-3-Clause | runtime |
| `stream-chain` | 4.2.6 | BSD-3-Clause | runtime |
| `stream-json` | 3.7.0 | BSD-3-Clause | runtime |
| `tokenx` | 1.3.0 | MIT | runtime |
| `write-file-atomic` | 7.0.0 | ISC | runtime |
| `ws` | 8.21.0 | MIT | runtime |
| `yaml` | 2.9.0 | ISC | runtime |
| `zod` | 4.6.6 | MIT | runtime |
| `frida` | 17.23.2 | LGPL-2.0 WITH WxWindows-exception-3.1 | optional |

### 7.2 `npm audit` (2026-11-26)
| Tree | Critical | High | Moderate | Low |
|---|---|---|---|---|
| Runtime (`--omit=dev`) | 0 | 0 | 2 | 0 |
| Full (incl. dev) | 0 | 0 | 7 | 0 |
Root cause in both: **`minimatch` 7.0.0–11.0.0 ReDoS-style DoS (GHSA-g3hv-75wg-m249)**, reached via `frida` (runtime, optional) and dev tools (`@electron/asar`, Stryker). npm's suggested fix (downgrading `frida` to 16.1.4) is a semver-major change; low practical risk for CAPFORGE if Frida-based tools are not enabled. Raw reports saved in `research/rea-audit/`.

## 8. Extensibility
| Mechanism | Assessment |
|---|---|
| New analysis provider | Implement `AnalysisProvider`/`AnalysisProviderCandidate` in a new provider folder, declare entry files in `module-layers.mjs`, wire in `src/composition/*`. **Compile-time, in-tree only** — no runtime plugin loader or public SDK. |
| New tool | Add a contract in `src/contracts/`, bind in `server/contractToolBindings.ts` and CLI; recorded catalog regenerated at build. |
| Upstream engines via MCP | Generic owned-MCP-client infrastructure (`OwnedMcpClient`) already wraps ida-pro-mcp/JEB/jadx — the most reusable extension idea. |
| Agent "skills" | `.agents/skills/reverse-engineer-anything/SKILL.md` installed into clients by setup. |
| Contribution policy | CONTRIBUTING "contribution scope" and fail-closed rule; out-of-scope: DRM/licence circumvention, cheats, auth bypass. |
| Consequence for CAPFORGE | Adding CAPFORGE-specific providers *inside* REA would require upstream PRs. CAPFORGE should keep its own provider interface and treat REA as one provider. |

## 9. Security posture
**Strengths:** explicit trusted/untrusted model; "selecting an input for static inspection does not authorize commands embedded in that input"; Ghidra used with ephemeral DBs, IDA read-only, no saving GUI databases; setup changes additive/idempotent with backups and explicit approval; no installation of unrelated software; credential redaction rules; loopback-only HTTP by default with host allow-list for non-loopback; private vulnerability reporting (SECURITY.md "Reporting a vulnerability"); CodeQL and mutation testing in CI; pinned exact dependency versions and `overrides` for vulnerable transitive packages.

**Limits CAPFORGE must compensate for:**
1. Runs with **host user permissions**; "not a general-purpose sandbox or a multi-tenant authorization service" (SECURITY.md).
2. HTTP transport has **no TLS/auth** and shares state across sessions → never expose beyond a CAPFORGE-controlled sandbox network namespace.
3. 42 destructive-hint tools (e.g., `install_adb_package`, `push_adb_file`, `instrument_with_frida`, `execute_rizin_command`, `gdb_console`, `act_on_build_computer`, `set_comment`) plus open-world runtime tools → CAPFORGE must **allow-list** tools, default to static read-only ones.
4. Tool annotations are hints (MCP spec: clients MUST treat them as untrusted unless from trusted servers); only 9 tools set `readOnlyHint` → CAPFORGE should maintain its own classification table, hash-pinned per REA version.
5. Very large attack surface (hundreds of format parsers processing untrusted input) → run in an isolated container with no network, read-only target mounts, CPU/memory/time limits.
6. `setup` modifies agent client configs — CAPFORGE should **not** run `rea setup`; it should launch `rea mcp` directly with an isolated `HOME`.
7. Install scripts: this audit used `--ignore-scripts`; CAPFORGE's provisioning must decide whether REA's `prepare`/postinstall behaviour is required and review it.

## 10. Maintenance signals
| Signal | Value (2026-11-26) |
|---|---|
| Repo created | 2026-04-14 |
| Commits on main | 10,559; 4,844 in the preceding 30 days |
| Contributors | ~510 author identities across all refs; top author `morluto` 6,415 commits; next 642, 387, 376 |
| Releases | 43 tags; recent: 6.7.0 (2026-10-18), 6.8.0 (10-25), 6.9.0 (11-12), 6.10.0 and 6.10.1 (11-20) |
| CI | 34 workflows incl. real-engine lanes and CodeQL |
| Issues | GitHub API reported ~1,125 open issues |
| Popularity | GitHub API reported an implausibly high star count; npm reported ~1.68M monthly downloads. **Not used as quality signals.** |
| Risks | Single dominant maintainer; very high churn (SDK version changed between tag and HEAD within a week); breaking changes likely across majors. |

## 11. Integration pathways for CAPFORGE

| Option | Description | Pros | Cons | Verdict |
|---|---|---|---|---|
| **A. Use as library** (import REA modules) | Import `rea-agents` internals into CAPFORGE's Node process | Lowest latency; direct access to Evidence types | **No public API** (`exports`/`main` absent); internal layering would break on every release; pulls 150+ runtime deps and LGPL openpgp into CAPFORGE's process; inherits host-permission model inside CAPFORGE | **Reject** |
| **B. MCP-broker client** (run `rea mcp` as a child server) | CAPFORGE Bridge/Engine launches pinned `rea-agents@<version>` over stdio inside a sandbox, filters tools, maps Evidence → CAPFORGE provenance | Uses REA's supported, stable surface; process isolation = licence isolation; exercises CAPFORGE's broker on a real, complex server; tool allow-listing and hash pinning possible | Process start-up cost; must track tool-catalog changes per version; output contracts are Evidence-shaped, need mapping | **Recommended (primary)** |
| **B′. CLI provider** (`rea <command> --json`) | One-shot invocations for batch analysis | Simple; good for CI pipelines | Fewer tools than MCP; per-call start-up; session features unavailable | Secondary, for batch jobs |
| **C. Pattern-only** | Re-implement selected ideas in CAPFORGE (Evidence ledger, provider ports, fail-closed admission, recorded catalogs) | No runtime dependency | Doesn't give CAPFORGE REA's analysis breadth | **Recommended (in addition to B)** |
| D. Fork/vendor | Copy REA source into CAPFORGE | Full control | Contradicts mandate ("do not blindly clone"); unmaintainable at REA's churn | Reject |

### 11.1 Recommended design (B + C)
1. **Provider adapter `rea-mcp`** in CAPFORGE's Reverse Engineering Engine implementing CAPFORGE's own `AnalysisProvider` interface; launches `rea mcp` (pinned exact version, lockfile, checksum) via stdio in a container with: no network, read-only target mount, scratch workspace, isolated `HOME`, CPU/mem/time limits.
2. **Tool allow-list v0** (static analysis of caller-supplied local files; none of these carry `destructiveHint` in v6.10.1): `inspect_artifact`, `analyze_javascript_application`, `analyze_web_bundle`, `inspect_api_contract`, `inspect_managed_artifact`, `inspect_elf_dependencies`, `inspect_pe_imports`, `list_strings`, `get_evidence_bundle` (the only one also marked `readOnlyHint`). Note several are `openWorldHint: true`, so network must be blocked at the sandbox, not trusted to hints. `export_evidence_bundle` is `destructiveHint: true` (writes a file) and is allowed only with a CAPFORGE-chosen scratch path. Everything else with `destructiveHint`, and all runtime/device/debugger tools, is **denied** until a CAPFORGE policy review classifies it.
3. **Catalog pinning:** at provisioning, record SHA-256 of REA's `tools/list` per version; any change requires re-approval (tool-poisoning defence).
4. **Evidence mapping:** keep REA `evidence_id`, `analysis_profile`, provider identity, REA version and target digest in CAPFORGE provenance records; REA findings enter the capability map as `inferred` until a CAPFORGE validation run marks an operation `verified`.
5. **Licence hygiene:** never redistribute IDA/Hopper/JEB; Ghidra/Kuna/JADX optional and BYO; document that REA (MIT) runs as a separate program.
6. **Contract tests** against two REA versions and against the MCP 2026-07-28 + 2025-11-25 protocol revisions.
7. **Upstream relationship:** report issues/PRs upstream rather than patching locally.

## 12. Licence verdict
- **REA code: MIT** — permissive; compatible with an Apache-2.0 CAPFORGE. Only obligation if REA code is copied: keep its copyright and licence notice (none copied).
- **Runtime npm deps:** permissive except **openpgp (LGPL-3.0+)** and optional **frida (LGPL-2.0 + wxWindows exception)**. When REA runs as a separate process (pathway B), these do not affect CAPFORGE's licence. If CAPFORGE ever *redistributes* `rea-agents` in an image, include REA's `THIRD_PARTY_NOTICES.md`, `licenses/` and LGPL texts and permit relinking/replacement as LGPL requires.
- **Delegated engines:** proprietary IDA/Hex-Rays, Hopper, JEB — **user-supplied only, never bundled**, and their EULAs may restrict automation/server use (REA's notices say to check seat/server/automation rights). GPL tools (GDB, Unicorn, Cutter, tshark) — invoke as separate programs; don't bundle into CAPFORGE distributions without review.
- **Use restrictions:** REA's DISCLAIMER limits intended use to lawful analysis and excludes DRM/licence-check circumvention, cheats, auth bypass, copying proprietary code. CAPFORGE's AUP should adopt equivalent terms.
- *Not legal advice; confirm with counsel before commercial redistribution.*

## 13. Open items
- Run REA's full test suite and `tsc` type-check in a CAPFORGE sandbox (not done here).
- Record the negotiated MCP protocol version and test REA against a 2026-07-28 stateless client.
- Review REA's `prepare`/install scripts before enabling them in provisioning.
- Build the CAPFORGE classification table for all 263 tools (start from `rea-6.10.1-mcp-tools.csv`).

## Sources (accessed 2026-11-26)
- https://github.com/morluto/rea (tag `rea-agents-6.10.1`, commit `8bb01b5`; files listed in §2)
- https://api.github.com/repos/morluto/rea ; https://api.github.com/repos/morluto/rea/releases ; https://api.github.com/users/morluto
- https://registry.npmjs.org/rea-agents ; https://api.npmjs.org/downloads/point/last-month/rea-agents
- https://github.com/anthropics/rea (HTTP 404) ; https://api.github.com/repos/anthropics/rea (404)
- https://github.com/advisories/GHSA-g3hv-75wg-m249
- https://modelcontextprotocol.io/specification/2026-07-28/server/tools

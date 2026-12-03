# CAPFORGE: Toward Universal Software Capability Discovery and Autonomous Agent Integration

### A Modular Infrastructure for Reverse Engineering, Harness Generation, Native MCP Brokerage, and Reusable Software Capabilities

**MetaMatrix Labs LLC** · Technical Whitepaper · **Draft 0.1** · 2026-11-26
**Status of this document:** First technical draft for collaborators, grant reviewers, sponsors and prospective investors. It describes a project in its earliest engineering phase.

> **Implementation status update (2026-11-26, after the first CI run).** The milestone-1 vertical slice now runs end to
> end against the real `jq` binary and passes in CI on Node 22 and 24 (PR #1): intake → inspection evidence → capability
> map → declarative harness → 15/15 validation cases → Capability Package → native MCP server (stdio, SDK v2) → external
> MCP client discovery and invocation → hash-chained audit record. This is verification by CAPFORGE's own automated
> tests, **not independent third-party verification**. Labels below that say "not yet verified" refer to the draft's
> writing time; the authoritative status is [docs/IMPLEMENTATION_STATUS.md](../IMPLEMENTATION_STATUS.md). Most platform
> capabilities described in this paper remain **Planned**.

---

## How to read this paper: status labels

Every capability in this paper is tagged with one of four labels. Readers should rely on these labels rather than on surrounding prose.

| Label | Meaning |
|---|---|
| **[EXISTING]** | Technology that exists today in third-party projects or standards, cited to a public source. CAPFORGE does not claim it. |
| **[CAPFORGE-FOUNDATION]** | CAPFORGE work that has been started (repository scaffolding, interface definitions, first vertical slice). **As of this draft, no CAPFORGE functionality has been independently verified.** Anything with this label is "in development", not "complete". |
| **[PROPOSED]** | A CAPFORGE design that has been specified in this paper but not built. |
| **[RESEARCH]** | A long-term objective with open research questions; feasibility is not established. |

This paper contains **no** performance benchmarks, adoption figures, market-size estimates, partners, customers or testimonials, because none have been established for CAPFORGE.

---

## 1. Executive summary

AI agents increasingly act on software through tool protocols such as the Model Context Protocol (MCP) [1]. Yet every application an agent touches still needs an integration that somebody wrote by hand — an MCP server, a plugin, a connector, a wrapper script. Large catalogues of such integrations exist [EXISTING] (e.g., Zapier MCP [14], Composio [15], Pipedream MCP [16], the official MCP Registry [5]), and so do tools that *help* agents understand software they were not designed to use: REA ("Reverse Engineer Anything") for evidence-based reverse engineering [7], and CLI-Anything for agent-authored command-line harnesses [9][10].

What is missing is a **shared, machine-checkable description of what a piece of software can do** — its operations, their inputs and outputs, their side effects and required permissions, how each was discovered, and whether each has been validated against the real application. CAPFORGE (Capabilities Forge) proposes such a description, the **CAPFORGE Capability Specification (CCS)**, together with:

- a **discovery and analysis pipeline** that can call existing reverse-engineering tools as pluggable providers [PROPOSED];
- a **harness generation methodology** that produces adapters calling the real application, with tests that fail when the application is absent [PROPOSED; methodology derived from CLI-Anything];
- a **capability compiler** that turns a CCS document plus its adapter into a portable, signed **Capability Package** [PROPOSED];
- a **sandboxed execution engine** with capability-level authorization and audit records [PROPOSED];
- a **native MCP server and broker** that expose validated capabilities and aggregate existing MCP servers [PROPOSED; first slice in development].

CAPFORGE is organised into three planes — Control (the Forge), Execution (the Engine), Protocol (the Bridge) — deployed initially as a single local process. The first milestone is a vertical slice on one open-source application: target intake → capability map → harness → package → validation → MCP exposure → external client invocation → audit record. **Status: [CAPFORGE-FOUNDATION], not yet verified.**

CAPFORGE is intended as open-core infrastructure maintained by MetaMatrix Labs LLC. We are seeking technical collaborators, grant funding and sponsors. Funding is not assured; the program list and budget in this paper are plans.

## 2. The current fragmentation of software-agent integrations

**[EXISTING] observations:**

- **Many protocols and packaging formats.** Agents reach software through MCP servers [1], vendor function-calling schemas, CLI tools with `--help` text, OpenAPI documents, browser automation (e.g., Playwright MCP [22]), and framework-specific tool abstractions in LangGraph, CrewAI and AutoGen [23]. Each has its own way to describe a tool.
- **Many catalogues.** Server listings are spread across the official MCP Registry [5], Smithery [17], Glama [18], PulseMCP [19], the Docker MCP Catalog [20] and curated lists [21]. Glama alone reported 131,368 servers on its index page on 2026-11-26 (self-reported) [18]. Quantity does not indicate which servers are maintained, safe, or correct.
- **Duplicated effort.** The same application is often wrapped several times by different authors with different scopes, different error semantics and different permission assumptions.
- **Uneven description of risk.** MCP tool definitions carry a name, description and JSON Schema [2]; they do not by themselves describe, in a standard machine-checkable way, *what the tool changes on the host*, *what evidence supports its behaviour*, or *whether it has been tested against the real application*. MCP offers optional tool `annotations` describing behaviour, but the specification states that clients **MUST** consider tool annotations untrusted unless they come from trusted servers, and that there **SHOULD** always be a human in the loop able to deny tool invocations [2].

## 3. Limitations of manually developed MCP integrations

These are structural properties of hand-written integrations, not criticisms of particular projects:

1. **Coverage follows popularity.** Hand-built catalogues prioritise widely used SaaS APIs. Local desktop software, scientific tools, internal applications and undocumented APIs are rarely covered.
2. **Drift.** When the underlying application changes, a hand-written wrapper silently breaks or mis-describes behaviour unless someone maintains tests against the real application.
3. **Protocol churn.** MCP itself evolves: the 2026-07-28 revision removed the `initialize` handshake and protocol-level sessions, added `server/discover`, moved tasks into an extension, and introduced Multi Round-Trip Requests [3]. Each hand-written server must be updated individually.
4. **One interface per implementation.** A hand-written MCP server is usually *only* an MCP server; the same operation is reimplemented for a CLI, an SDK or a REST API.
5. **Security is per-author.** Least privilege, sandboxing, destructive-operation gating and audit logging are implemented (or not) separately in every server. Prompt injection and related risks are discussed in the MCP project's own security guidance (e.g., the local-server security tutorial for 2026-07-28) [2a].

## 4. The emerging need for universal capability infrastructure

We use "universal" as a direction, not a claim. No system can make *every* program agent-operable: some software is closed, obfuscated, licence-restricted, or unsafe to automate. The need we see is for infrastructure that:

- **Separates knowledge from transport.** A single description of an operation should generate an MCP tool, a CLI command and an SDK method.
- **Records evidence and confidence.** Each operation should say whether its behaviour was *verified* (executed and checked), *inferred* (from static analysis or documentation), *inaccessible*, or *unsupported*.
- **Makes risk explicit.** Each operation should declare permission classes (read, write, execute, network, administrative, destructive) so a policy engine — not a model's judgement — decides what runs.
- **Is portable and verifiable.** A capability should be a signed, versioned artifact with provenance that someone else can inspect, install and re-validate.

Related [EXISTING] building blocks: OpenAPI-based generators produce multi-language clients when a spec exists (OpenAPI Generator [24], FastMCP's OpenAPI integration [25]); traffic-capture tools reconstruct undocumented REST APIs (mitmproxy2swagger [26]); MCP gateways add policy and aggregation (IBM ContextForge [27], Docker MCP Gateway [20], Microsoft MCP Gateway [28]). CAPFORGE's proposal is to connect these via a common specification rather than to replace them.

## 5. Research into REA and CLI-Anything

Full audits: `docs/research/REA-verification-and-audit.md` and `docs/research/CLI-Anything-audit.md`.

### 5.1 REA — Reverse Engineer Anything [EXISTING]
**Identity.** `morluto/rea` (https://github.com/morluto/rea), owned by the GitHub user `morluto`, MIT-licensed, distributed as the npm package `rea-agents` and at rea.tools; MCP registry name `io.github.morluto/rea` [7][8]. Confirmed by MetaMatrix Labs as the REA project this work builds on. Audited at release **v6.10.1** (tag `rea-agents-6.10.1`, commit `8bb01b5`); full audit in `docs/research/REA-verification-and-audit.md`.

**Architecture (observed in source).** A single TypeScript/Node.js codebase (≈3,000 source files, ≈1,600 test files) with strictly enforced inward layering — domain → contracts → ports → providers → application workflows → composition → adapters — checked in CI. The same application workflows back two adapters: an **MCP server** and a **CLI**. Deep analysis is delegated to external providers behind an `AnalysisProvider` port (`identity()`, `capabilities()`, `createClient(target, profile)`), selected deterministically per target with no silent fallback. Providers include Ghidra and Kuna (Apache-2.0), IDA/Hex-Rays, Hopper and JEB (proprietary, user-supplied), Rizin, GDB, Frida, JADX, Apktool, ADB, Binwalk/Unblob and others. Some upstream engines are themselves reached as MCP servers that REA supervises as child processes — REA is both an MCP server and an MCP client.

**MCP surface.** With the official TypeScript SDK v2 (`@modelcontextprotocol/server`/`client` 2.3.1 at the audited tag), REA v6.10.1 advertised **263 tools and 6 prompts** and no resources when enumerated with an MCP client on 2026-11-26; 42 tools carry `destructiveHint`. Transport is stdio by default; opt-in Streamable HTTP binds to loopback by default but has no TLS or client authentication, and its own security policy states REA "is not a general-purpose sandbox or a multi-tenant authorization service" [7].

**Targets.** Native binaries (PE/ELF/Mach-O and language-specific metadata for Go, Rust, Swift/ObjC), JavaScript/Electron, web pages and captures, WebAssembly, .NET, Java/Android, Flutter, IL2CPP, EVM, Python bytecode, firmware/UEFI, packet captures, signal recordings, SQLite, and runtime/process/UI behaviour captures.

**Evidence model.** Every evidence-producing tool returns a canonical Evidence record (normalized result, optional raw provider output, analysis profile, identity) with explicit limitations and coverage gaps; absence of a finding is never treated as proof of absence.

**Licensing.** REA's code is MIT. Its runtime npm dependencies are permissive except `openpgp` (LGPL-3.0+) and optional `frida` (LGPL-2.0 with wxWindows exception); `npm audit` reported no high or critical advisories (two moderate, via `minimatch`). Several delegated engines are proprietary or GPL and are bring-your-own.

**What CAPFORGE adopts as patterns:** (a) Evidence records with identity, provenance, explicit unknowns and integrity checks; (b) engines as **providers behind a port**; (c) one implementation behind multiple front-ends; (d) the split between static inspection and runtime interaction; (e) fail-closed admission of tools with unresolved side effects; (f) a published responsible-use policy.

**Gaps relative to CAPFORGE goals:** REA's product is *understanding* — evidence, pseudocode, module and call graphs — that an agent uses to write its own code; it does not emit portable, typed, permission-classified operation contracts for another runtime to execute. It has no public library API (`package.json` declares only CLI binaries), new providers are added in-tree at compile time, execution uses host permissions, and authorization is delegated to the MCP host.

**Integration decision.** CAPFORGE will consume REA as an **external, version-pinned MCP provider** running inside a CAPFORGE sandbox (no network, read-only target mounts, isolated home directory), with a CAPFORGE-maintained allow-list that starts with static, non-destructive tools and a hash-pinned tool catalog per REA version. REA findings enter CAPFORGE capability maps as *inferred* until CAPFORGE validation marks them *verified*. CAPFORGE will not import REA as a library, fork it, or redistribute proprietary engines.

### 5.2 CLI-Anything [EXISTING]
**Identity.** `HKUDS/CLI-Anything`, Apache-2.0, from the Data Intelligence Lab at HKU; accompanying paper arXiv:2606.03854 [9][10].

**Architecture.** A methodology document (`HARNESS.md`) plus agent plugins/slash commands that direct a coding agent through seven phases: codebase analysis, CLI design, implementation, test planning, test implementation, documentation (including `SKILL.md`), and packaging. Each harness is a Python/Click package with a stateful REPL and subcommands, `--json` output, and a backend module that invokes the real application. At audit time the repository contained 69 harness directories and its registry listed 79 CLIs [9].

**What CAPFORGE adopts:** the *authentic backend* rule ("tests fail, not skip, when the software is missing"); probe-before-mutate command design; test plans before tests; verifying outputs by structure and content, not exit codes.

**Gaps relative to CAPFORGE goals:** the operation surface lives in prose and code written by an agent; there is no machine-validated intermediate representation; permission and side-effect handling is per-harness; execution uses host permissions; MCP is incidental rather than generated.

### 5.3 Synthesis
REA is strongest at *discovery with evidence*; CLI-Anything at *operational harnesses with real tests*. Neither, by its own documentation, provides a shared contract connecting the two to multiple protocols under one policy engine. That contract is CAPFORGE's proposed contribution. CAPFORGE will consume REA as an optional external provider (via MCP/CLI, version-pinned, sandboxed) and use CLI-Anything's methodology as quality gates. It will not fork or vendor either project.

## 6. CAPFORGE's proposed architecture

**[PROPOSED]** Data flow:

```mermaid
flowchart LR
  T[Target intake<br/>repo / binary / web app / API / MCP server] --> I[Target identification<br/>type, licence, risk]
  I --> A[Analysis pipeline<br/>providers: source scan, REA, Ghidra, traffic capture, docs]
  A --> E[(Evidence store<br/>provenance, digests)]
  E --> M[Capability map<br/>candidate operations]
  M --> H[Harness generation<br/>adapter calling real app]
  H --> V[Validation<br/>real-backend tests in sandbox]
  V --> C[Capability compiler<br/>CCS + adapter -> signed package]
  C --> R[(Capability registry)]
  R --> B[Bridge: MCP server / CLI / SDK / REST]
  B --> X[Engine: sandboxed invocation + policy + audit]
```

Design principles:
1. **Modular monolith first.** One deployable process with strict internal module boundaries; services are extracted only when a measured need appears.
2. **Providers, not rewrites.** Analysis engines (REA, Ghidra, radare2/Rizin, JADX, mitmproxy) are external providers behind a `AnalysisProvider` interface.
3. **Spec is the source of truth.** All interfaces are generated from, or validated against, the CCS.
4. **Untrusted by default.** Targets, generated code, external MCP servers and model outputs are untrusted inputs.
5. **Honest status.** Every operation carries a verification status that the Bridge exposes to clients.

Initial technology proposal, under evaluation via ADRs: TypeScript on Node.js; Fastify for HTTP; the official MCP TypeScript SDK v2 packages (`@modelcontextprotocol/server`/`client`, Apache-2.0, 2.4.0 on 2026-11-26) [4]; SQLite for local and PostgreSQL for hosted deployments via Drizzle ORM (Apache-2.0); Vitest (MIT); Docker/Podman for isolation. These are proposals, not decisions; ADRs record alternatives.

## 7. Three-plane system architecture

```mermaid
flowchart TB
  subgraph Control["Control Plane — The Forge"]
    UI[Dashboard] --- PRJ[Projects & targets] --- ORC[Discovery orchestration] --- CMP[Compiler] --- REG[Registry] --- ADM[Users/roles]
  end
  subgraph Execution["Execution Plane — The Engine"]
    POL[Policy & permission enforcement] --- SBX[Sandbox workers] --- RT[Harness runtime] --- AUD[Audit log]
  end
  subgraph Protocol["Protocol Plane — The Bridge"]
    MCPS[MCP server] --- MCPC[MCP client/broker] --- CLI[CLI] --- SDK[TS/Python SDK] --- REST[REST]
  end
  Control -- "publish package (signed)" --> Execution
  Protocol -- "InvocationRequest(principal, capabilityId, input)" --> Execution
  Execution -- "InvocationResult + AuditRecordId" --> Protocol
  Control -- "registry queries" --> Protocol
```

| Plane | Owns | Does not own | Contract (proposed) |
|---|---|---|---|
| **Control — the Forge** | Targets, analysis jobs, evidence, CCS documents, compilation, registry, versions, users | Running target code | `ForgeAPI`: create target, run analysis, compile, publish |
| **Execution — the Engine** | Sandboxed invocation, adapters, state handles, permission checks, approval gates, timeouts, resource limits, audit log | Protocol details, UI | `InvocationRequest` → `InvocationResult` (typed, includes `auditId`, `verificationStatus`) |
| **Protocol — the Bridge** | MCP server and broker, CLI, SDKs, REST, agent authentication, capability filtering | Execution logic | Maps protocol calls 1:1 onto `InvocationRequest`; never shells out on its own |

Key rule: **the Bridge never executes anything itself.** An MCP `tools/call` and a CLI command produce the same `InvocationRequest`, pass the same policy checks and produce the same audit record. This is what "a single capability implementation reusable across multiple protocols" means operationally.

## 8. The CAPFORGE Capability Specification (CCS)

**[PROPOSED; schema drafting is CAPFORGE-FOUNDATION work]** The CCS is a versioned document (YAML or JSON; validated with JSON Schema 2020-12, aligning with MCP's 2026-07-28 allowance for full 2020-12 keywords in tool schemas [3]).

Illustrative fragment (not a final schema):

```yaml
ccs: "0.1"
target:
  id: "org.example.app"
  name: "Example App"
  version: ">=3.2 <4"
  source: { kind: git, url: "https://…", commit: "…" }
  licence: "GPL-3.0-or-later"
operations:
  - id: "document.export_pdf"
    summary: "Export an open document to PDF using the application's own renderer."
    input:  { $ref: "schemas/export_pdf.input.json" }
    output: { $ref: "schemas/export_pdf.output.json" }
    execution: { method: subprocess, adapter: "adapter/export.ts#exportPdf", timeoutMs: 60000 }
    permissions: [read, write]          # read | write | execute | network | admin | destructive
    sideEffects:
      - { kind: file_write, scope: "${workspace}/out/*.pdf" }
    failures:
      - { code: BACKEND_MISSING, retryable: false }
      - { code: INVALID_DOCUMENT, retryable: false }
    evidence:
      - { kind: source_reference, ref: "src/export/pdf.cpp:120-188", provider: "source-scan@0.1" }
      - { kind: validation_run, ref: "tests/export_pdf.e2e", result: pass, at: "…" }
    status: verified                     # verified | inferred | inaccessible | unsupported
    confidence: high                     # with documented rubric
    security: { classification: low, approval: none }
provenance:
  generatedBy: "capforge@0.1.0"
  inputsDigest: "sha256:…"
  signatures: []
```

Required fields map to the mandate: identity, operations, schemas, inputs/outputs, dependencies, execution method, permissions, side effects, failure conditions, validation evidence, confidence, version compatibility, provenance, and security classification.

**Capability Package** (initial layout, to be refined by ADR):
```
capability-package/
  manifest.yaml          # CCS document + package metadata
  capability-map.json    # operation graph and evidence index
  adapter/               # implementation invoked by the Engine
  schemas/               # JSON Schema 2020-12
  tests/                 # real-backend validation suite
  security/              # permission manifest, SBOM, signatures
  documentation/
  mcp/ cli/ sdk/         # generated interface descriptors (derived, reproducible)
```
Generated interface directories are *derived artifacts*: they must be reproducible from `manifest.yaml` + `adapter/`.

## 9. Harness generation methodology

**[PROPOSED; derived from CLI-Anything's methodology [9] with additions]**

1. **Identify the real interface.** Prefer, in order: documented API/SDK → bundled CLI → file-format manipulation + application renderer → local IPC/REST → UI automation (last resort). Record which was chosen and why.
2. **Probe before mutate.** Every target gets read-only probe operations first (`version`, `info`, `list`), validated before any write operation is generated.
3. **Generate adapter code against the CCS**, not free-form. Generated code may be produced by deterministic templates or by a model, but is always treated as untrusted until reviewed and validated.
4. **Authentic-backend tests.** Each operation must have at least one test that invokes the real application in the sandbox and checks outputs structurally (format magic bytes, schema validation, content assertions). Missing backend = failure.
5. **Status assignment from evidence, not assertion.** An operation becomes `verified` only when its validation run passed for a recorded application version and digest.
6. **Regression on upgrade.** A new application version re-runs validation; operations that fail are downgraded automatically.
7. **Human review gate** for any operation classified `execute`, `admin` or `destructive`.

What CAPFORGE will *not* do: generate wrappers that echo success without calling the application; mark operations verified because code compiled; or silently fall back to UI automation.

## 10. Native MCP architecture

**[PROPOSED; MCP server slice is CAPFORGE-FOUNDATION]**

**Targets.** MCP specification **2026-07-28** (labelled latest on the spec site on 2026-11-26) [3], with backward compatibility to 2025-11-25 clients where the official SDK supports it — to be confirmed by contract tests.

**Server role.** Each verified operation in installed packages is exposed as an MCP tool whose `inputSchema`/`outputSchema` come directly from the CCS. Design choices driven by the 2026-07-28 changes [3]:
- *Statelessness:* application state (open documents, sessions) is represented by explicit server-minted **handles** returned and accepted as tool arguments, matching the removal of protocol sessions.
- *`server/discover`:* advertises CAPFORGE identity, supported versions and capability filters.
- *Deterministic tool ordering* and `ttlMs`/`cacheScope` hints on list results.
- *Long-running operations* via the official `io.modelcontextprotocol/tasks` extension.
- *Approval gates* via Multi Round-Trip Requests (`input_required`) rather than server-initiated requests.
- *Authorization* via the MCP authorization framework (OAuth 2.1-based) for HTTP transports, including `iss` validation [3]; stdio for local single-user use.
- *Tool metadata* includes CCS `status`, `permissions` and `confidence` so clients can filter; CAPFORGE still enforces policy server-side regardless of client behaviour.

**Client/broker role.** CAPFORGE connects to external MCP servers (discovered via the official registry's `server.json` format [5][6] or configured manually), inspects tools/resources/prompts, and can re-expose a filtered subset. External tools are labelled `external-unverified` and their descriptions are treated as untrusted text (tool-poisoning defence): descriptions shown to models are sanitised and length-bounded, and tool definitions are pinned by hash so changes require re-approval.

**Explicit non-goals.** No proprietary MCP extensions without a documented reason; MCP is not a shell-command proxy — every tool maps to a CCS operation executed by the Engine.

## 11. Security and governance

**[PROPOSED; threat model is CAPFORGE-FOUNDATION documentation]** See `THREAT_MODEL.md` in the repository.

| Threat | Primary controls (proposed) |
|---|---|
| Malicious repositories / binaries | Analysis in isolated containers; no network by default; read-only mounts; resource limits |
| Prompt injection via target content or tool output | Target-derived text is data, never instructions; structured outputs; model-facing text sanitised; policy decisions not delegated to models |
| Malicious or buggy generated harnesses | Generated code untrusted; static checks; sandboxed execution; human review for high-risk classes |
| Arbitrary code execution / privilege escalation | Rootless containers or equivalent; seccomp/AppArmor profiles where available; no host credentials in workers |
| Dependency confusion / supply chain | Lockfiles, pinned digests, SBOM generation, dependency audit in CI, signed packages |
| Credential exposure | Secrets injected per invocation via scoped broker; never written to packages or logs |
| Filesystem access / exfiltration | Per-invocation workspace; declared `sideEffects` scopes enforced; egress deny-by-default with allow-lists |
| MCP tool poisoning (external servers) | Hash-pinned tool definitions, re-approval on change, description sanitisation, `external-unverified` labelling |
| Resource exhaustion | CPU/memory/time limits, concurrency quotas |
| Destructive operations | `destructive` class requires explicit approval per invocation; dry-run where supported; audit |

**Governance.** Permission classes `read · write · execute · network · admin · destructive` are mandatory on every operation. Audit records capture principal, capability id/version, input digest, decision, result digest, duration and sandbox profile. CAPFORGE distinguishes **analysing** software (static, read-only) from **interacting with** it (execution), with separate authorization. CAPFORGE's acceptable-use policy will follow principles similar to REA's [7]: lawful analysis, interoperability and authorized targets only; no DRM/licence circumvention.

## 12. Technical differentiation

Stated as hypotheses CAPFORGE must demonstrate:

1. **A shared, machine-checkable capability contract** with evidence and verification status as first-class fields. Existing tool schemas (MCP [2], OpenAPI) describe *shape*; CCS also describes *risk, provenance and proof*.
2. **Validation tied to real application behaviour** as a gate to exposure (from CLI-Anything's principle [9], made machine-enforced).
3. **Protocol-independent execution:** one Engine path for MCP, CLI and SDK, so policy and audit cannot diverge by interface.
4. **Provider-agnostic discovery** that composes existing RE and API-discovery tools rather than reimplementing them.

What CAPFORGE does **not** claim: to be the first integration platform, to have more connectors than catalogues such as Zapier MCP [14] or Composio [15], or to make every program automatable. Gateways such as IBM ContextForge [27] already provide registry/guardrail functions; CAPFORGE should interoperate with or learn from them.

## 13. Practical applications and use cases

All **[PROPOSED]**:
- **Open-source desktop tools** (office, media, CAD, GIS): expose verified export/convert/inspect operations to agents.
- **Internal line-of-business applications** without APIs: build private capability packages from source or traffic, with audit trails.
- **Legacy and scientific software:** wrap batch-mode CLIs with typed contracts and reproducible execution.
- **MCP estate governance:** aggregate existing MCP servers behind one broker with hash-pinned tool definitions and per-principal filtering.
- **Security review of agent tooling:** use capability manifests and SBOMs to review what agents are allowed to do.
- **EIDOLON integration (MetaMatrix Labs):** an internal agent system consuming CAPFORGE over MCP; CAPFORGE does not depend on it.

## 14. Target developer ecosystem

- **Agent builders** using MCP clients or orchestration frameworks (LangGraph, CrewAI, AutoGen, mcp-use) [23].
- **Open-source maintainers** who want to publish an official, validated capability package for their application.
- **Platform/security teams** that must govern which tools agents can use.
- **Reverse-engineering and API-discovery tool authors** who could ship CAPFORGE analysis providers.
- **Standards participants** in the MCP community and AAIF working groups (Security & Privacy; Identity & Trust; Observability & Traceability) [6].

## 15. Open-core business model

**[PROPOSED]** Details: `docs/funding/I-commercialization-and-licensing.md`.

- **Community edition (open source):** CCS specification, compiler, local Engine with sandboxing, MCP server/broker, CLI, SDKs, package format and signing tools.
- **Self-hosted professional / enterprise:** SSO/RBAC, multi-tenant policy, central audit export, private registry federation, long-term support.
- **Hosted service:** managed registry and execution for teams that do not want to operate sandboxes.
- **Managed integration services:** building and maintaining capability packages for specific customer applications.

Licensing recommendation (preliminary, pending dependency review): **Apache-2.0** for the community core and the CCS specification text under a permissive documentation licence; commercial features as separately licensed modules. Rationale: compatibility with the MCP SDK's Apache-2.0 direction [4], REA (MIT) and CLI-Anything (Apache-2.0), and patent grant clarity. Source-available licences (e.g., BSL) are not recommended for the core because they would reduce eligibility for open-source grants that require OSI-approved licences (e.g., Sovereign Tech Fund [30], NLnet [29]).

## 16. Development roadmap

Measurable milestones (dates are targets from project start, not commitments):

| Phase | Deliverable | Exit criterion (measurable) | Status |
|---|---|---|---|
| 0 Research | Audits, ADRs, threat model, whitepaper draft | Documents merged; REA source verified | Done (REA = morluto/rea, owner-confirmed); merge pending PR #1 |
| 1 Core platform | Repo, CI, backend skeleton, DB schema, engine interfaces | CI green on every PR; type-check + lint + unit tests run in CI | CI green (PR #1); DB schema deferred (ADR-0004) |
| M1 Vertical slice | One open-source app end-to-end | External MCP client lists and invokes ≥1 verified operation; audit record produced; real-backend test passes in CI | Exit criteria met in CI (PR #1, jq 1.7, Node 22 + 24); not independently verified |
| 2 Discovery | Target identification; ≥2 analysis providers | Evidence records with provenance for 3 target types | Planned |
| 3 Harness generation | Template + generation pipeline | ≥3 applications with ≥5 verified operations each | Planned |
| 4 Compiler | CCS v0.1 schema; package format; signing | Packages reproducible byte-for-byte from inputs; signature verification test | Planned |
| 5 MCP infrastructure | Broker, auth, filtering | Contract tests against 2026-07-28 and 2025-11-25 clients | Planned |
| 6 Security | Sandbox hardening, SBOM, scans | Documented sandbox escape tests; dependency audit gate in CI | Planned |
| 7 EIDOLON adapter | Integration | EIDOLON discovers and invokes a verified capability | Planned |
| 8 Ecosystem | Docs, SDKs, community packages | External contributor merges a package | Planned |

The 12-month operational roadmap is in `docs/funding/G-12-month-roadmap.md`.

## 17. Resource requirements

Assumption-based; see `docs/funding/F-preliminary-budget.md`.
- **People (core):** founder/lead engineer; one systems/security engineer; part-time protocol engineer; part-time technical writer/developer advocate. Security review by an external party before any public release.
- **Compute:** developer workstations; CI runners able to run containers and desktop applications headlessly; a small staging host. Optional ARM (Raspberry Pi-class) target for portability testing.
- **Third-party software:** open-source RE providers (Ghidra, radare2/Rizin, JADX) at no licence cost; commercial providers (IDA, Hopper) only if a funded use case requires them.

## 18. Funding requirements

CAPFORGE is currently self-funded by MetaMatrix Labs LLC. The preliminary 12-month budget (`F-preliminary-budget.md`) presents three scenarios built from labelled assumptions. Candidate sources researched on 2026-11-26 include U.S. NSF SBIR/STTR Phase I (up to $305,000; Project Pitch required; next full-proposal deadline 2027-03-04) [31], cloud credit programs (AWS Activate [33], Google for Startups Cloud [34], Microsoft for Startups [35]), the GitHub Secure Open Source Fund ($10,000 per project, rolling) [32], the OpenAI Cybersecurity Grant Program (rolling; defensive projects) [36], and accelerators such as Y Combinator [37]. Several prominent open-source funds (Sovereign Tech Fund [30], FLOSS/fund [38], NLnet [29]) are documented as **poor near-term fits** because they fund established projects, require a European dimension, or exclude most AI-related work. **No funding has been applied for or received.** See `docs/funding/C-grant-opportunity-report.md`.

## 19. Potential economic and ecosystem impact

Qualitative and conditional; no estimates are offered.
- If a shared capability specification is adopted, maintainers could publish one validated package instead of separate integrations per agent framework, reducing duplicated work.
- Explicit permission classes and audit records could make agent tool use more reviewable for security teams.
- Open evidence formats could let RE and API-discovery tools interoperate with agent tooling without bespoke glue.
These outcomes depend on adoption that has not occurred.

## 20. Risks, limitations, and research challenges

| Risk / challenge | Notes | Label |
|---|---|---|
| **Automatic capability inference is hard** | Mapping code or traffic to correct, safe operations is an open problem; models can hallucinate operations. CAPFORGE's mitigation is to require validation evidence before exposure. | [RESEARCH] |
| **Validation coverage** | Real-backend tests prove specific paths, not full behaviour. Confidence rubrics must be conservative. | [RESEARCH] |
| **Sandbox escape and side effects** | Running arbitrary applications safely, especially GUI apps, is difficult; containers are not a complete security boundary. | [RESEARCH] |
| **Legal** | Reverse engineering may be restricted by law or licence; CAPFORGE needs per-target authorization records and an acceptable-use policy. Not legal advice; counsel review required. | Ongoing |
| **Protocol churn** | MCP changed substantially in 2026-07-28 [3]; further changes are likely. | Ongoing |
| **Ecosystem competition** | Well-funded catalogues and gateways exist; REA or CLI-Anything could add similar layers. | Ongoing |
| **Upstream dependency risk** | REA and CLI-Anything are young (repos created 2026-03/04) and release rapidly; integrate via stable external contracts only. | Ongoing |
| **Small team** | Scope must stay narrow; the first milestone is one application. | Ongoing |
| **Closed / obfuscated software** | Many targets will be classified `inaccessible` or `unsupported`; that is a correct outcome, not a failure. | Accepted |

## 21. Conclusion and invitation to collaborate

CAPFORGE starts from a modest, testable claim: that a shared, evidence-carrying capability specification, validated against real applications and served through one policy-enforcing engine, makes agent integrations more reusable and more governable than hand-written wrappers. The project is at the foundation stage. We invite:

- **Engineers and researchers** in reverse engineering, program analysis, sandboxing and MCP to review the CCS draft and threat model;
- **Open-source maintainers** willing to pilot a capability package for their application;
- **Funders and sponsors** interested in open agent-infrastructure and software security;
- **Standards participants** to discuss whether capability-level metadata (permissions, side effects, evidence) belongs in MCP extensions or adjacent specifications.

Contact: MetaMatrix Labs LLC (GitHub personal user account `O-MetaMatrixLabs-O`, not a GitHub organization). Repository visibility is private during initial development.

---

## References (all opened 2026-11-26)

1. Model Context Protocol — https://modelcontextprotocol.io
2. MCP Specification 2026-07-28, Tools — https://modelcontextprotocol.io/specification/2026-07-28/server/tools ; Authorization (OAuth 2.1-based) — https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization
2a. MCP security tutorials (source) — https://github.com/modelcontextprotocol/modelcontextprotocol/tree/main/docs/docs/2026-07-28/tutorials/security
3. MCP 2026-07-28 changelog ("Key Changes") — https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/docs/specification/2026-07-28/changelog.mdx
4. MCP TypeScript SDK — https://github.com/modelcontextprotocol/typescript-sdk ; npm metadata https://registry.npmjs.org/@modelcontextprotocol/server
5. Official MCP Registry — https://github.com/modelcontextprotocol/registry ; API https://registry.modelcontextprotocol.io/v0/servers
6. Agentic AI Foundation — https://aaif.io
7. REA: Reverse Engineer Anything — https://github.com/morluto/rea
8. REA website / npm — https://rea.tools ; npm metadata https://registry.npmjs.org/rea-agents
9. CLI-Anything — https://github.com/HKUDS/CLI-Anything
10. Yang, Fan, Huang. "CLI-Anything: Towards Agent-Native Computer Use." arXiv:2606.03854 — https://arxiv.org/abs/2606.03854
11. Ghidra — https://github.com/NationalSecurityAgency/ghidra
12. radare2 — https://github.com/radareorg/radare2 ; Rizin — https://github.com/rizinorg/rizin
13. JADX — https://github.com/skylot/jadx ; Frida — https://github.com/frida/frida
14. Zapier MCP — https://zapier.com/mcp
15. Composio — https://composio.dev ; https://github.com/ComposioHQ/composio
16. Pipedream MCP — https://mcp.pipedream.com
17. Smithery — https://smithery.ai
18. Glama MCP servers — https://glama.ai/mcp/servers
19. PulseMCP — https://www.pulsemcp.com
20. Docker MCP Catalog — https://hub.docker.com/mcp ; Docker MCP Gateway — https://github.com/docker/mcp-gateway
21. awesome-mcp-servers — https://github.com/punkpeye/awesome-mcp-servers
22. Playwright MCP — https://github.com/microsoft/playwright-mcp
23. LangGraph — https://github.com/langchain-ai/langgraph ; CrewAI — https://github.com/crewAIInc/crewAI ; AutoGen — https://github.com/microsoft/autogen ; mcp-use — https://github.com/mcp-use/mcp-use
24. OpenAPI Generator — https://openapi-generator.tech
25. FastMCP OpenAPI integration — https://gofastmcp.com/integrations/openapi
26. mitmproxy2swagger — https://github.com/alufers/mitmproxy2swagger
27. IBM ContextForge — https://github.com/IBM/mcp-context-forge
28. Microsoft MCP Gateway — https://github.com/microsoft/mcp-gateway
29. NLnet — https://nlnet.nl/funding.html ; https://nlnet.nl/propose/
30. Sovereign Tech Fund — https://www.sovereign.tech/programs/fund
31. NSF SBIR/STTR NSF 26-510 — https://www.nsf.gov/funding/opportunities/small-business-innovation-research-small-business-technology/nsf26-510/solicitation ; https://seedfund.nsf.gov/
32. GitHub Secure Open Source Fund — https://resources.github.com/github-secure-open-source-fund/
33. AWS Activate — https://aws.amazon.com/startups/credits
34. Google for Startups Cloud Program — https://cloud.google.com/startup
35. Microsoft for Startups — https://www.microsoft.com/en-us/startups
36. OpenAI Cybersecurity Grant Program — https://openai.com/form/cybersecurity-grant-program/
37. Y Combinator — https://www.ycombinator.com/apply ; https://www.ycombinator.com/deal
38. FLOSS/fund — https://floss.fund ; https://floss.fund/faq/

# Related work and credible novelty

**Date:** 2026-12-02 (America/Chicago)
**Rule:** only systems and papers whose pages were actually opened (this pack or the earlier CAPFORGE audits) are cited. This is not a complete literature review. "To our knowledge" is scoped to these sources.

## What was opened

| Source | What it is | Opened |
| --- | --- | --- |
| [morluto/rea](https://github.com/morluto/rea) | "Reverse Engineer Anything": MIT TypeScript agent tooling and an MCP server exposing many analysis tools | Full CAPFORGE audit at v6.10.1, 2026-12-02; see `docs/research/REA-verification-and-audit.md` |
| [HKUDS/CLI-Anything](https://github.com/HKUDS/CLI-Anything) and [arXiv:2606.03854](https://arxiv.org/abs/2606.03854) | Methodology + agent plugin that writes Python CLI harnesses for existing applications; Apache-2.0 | Audit 2026-11-26 (`docs/research/CLI-Anything-audit.md`); GitHub landing page re-opened 2026-12-02 |
| [AWS Labs OpenAPI MCP Server](https://github.com/awslabs/mcp/blob/main/src/openapi-mcp-server/README.md) (raw README) | Dynamically creates MCP tools/resources from OpenAPI 3.x specs, with auth, tag filters, and optional output validation | 2026-12-02 |
| [IBM ContextForge (mcp-context-forge)](https://github.com/IBM/mcp-context-forge) | Apache-2.0 AI gateway/registry/proxy that federates MCP, A2A, and REST/gRPC, with governance, auth, and observability; docs/changelog also consulted | 2026-12-02 |
| [Composio Connect docs](https://docs.composio.dev/docs/composio-connect) | Hosted catalog of 1,500+ app integrations exposed to agents via seven meta-tools (search, schemas, multi-execute, OAuth, …) | 2026-12-02 |
| Official [MCP Registry](https://registry.modelcontextprotocol.io/) | Public catalog of MCP servers | 2026-12-02 |
| [modelcontextprotocol/servers](https://github.com/modelcontextprotocol/servers) | Reference MCP servers repository (landing page) | 2026-12-02 |
| Patil et al., *Gorilla: Large Language Model Connected with Massive APIs*, [arXiv:2305.15334](https://arxiv.org/abs/2305.15334) / NeurIPS 2024 | Fine-tuned LLaMA for API-call generation; APIBench; retriever-aware training to reduce hallucinated calls | 2026-12-02 (arXiv and conference PDF abstract/methods excerpts) |
| Qin et al., *ToolLLM*, [arXiv:2307.16789](https://arxiv.org/abs/2307.16789) | ToolBench from 16,464 RapidAPI REST APIs; ToolLLaMA; ToolEval | 2026-12-02 (arXiv HTML) |
| Du, Wei, Zhang, *AnyTool*, [arXiv:2402.04253](https://arxiv.org/abs/2402.04253) | Hierarchical GPT-4 function-calling agent over 16k+ RapidAPI tools, with self-reflection; AnyToolBench | 2026-12-02 (arXiv abstract/body excerpts) |
| [Gitea API docs](https://docs.gitea.com/api/) | MIT-licensed official OpenAPI 3.0.3 surface (used as a *target*, not a competitor) | 2026-12-02 |

Earlier CAPFORGE research also reviewed the official MCP specification and TypeScript SDK (`docs/research/MCP.md`, `MCP-spec-and-registries.md`). Those reviews stand; this document does not repeat them.

## How these lines of work relate

### CLI-Anything (harness writing by an agent)

CLI-Anything is a *procedure* for a coding agent to write a real-backend Python CLI and tests. CAPFORGE should learn from its "call the real software" rule and its test discipline. It does not, in the audited materials, produce a machine-checkable capability specification, a uniform permission taxonomy, fail-closed classification with a published destructive-FN metric, or default sandboxing. Harness quality depends on the agent and the reviewer. **CAPFORGE must not claim to be the first to wrap existing software for agents.**

### REA (reverse engineering tools as MCP)

REA exposes analysis engines to an agent. That is a valuable *evidence source* for later CAPFORGE work (planned, not implemented), not a capability compiler with validation-gated exposure and least-privilege classes. Integration posture remains: separate, version-pinned process; inferred-only findings until CAPFORGE validates them. See the v6.10.1 audit.

### OpenAPI-to-MCP generators

The AWS Labs OpenAPI MCP Server (and systems like it) already automates "spec → MCP tools." IBM ContextForge similarly virtualizes REST APIs as MCP tools and then *governs* them. **Generating MCP tools from a structured OpenAPI document is not a novel claim.** CAPFORGE's proposed difference on this class of target is narrower: permission classification with a fail-closed safety metric, validation against the live service before a `verified` label, default least privilege (not one tool per path by default), and the same IR used for CLIs that have no OpenAPI file. Phase I must compare against a generator of this type on Gitea, not ignore it.

### MCP gateways, registries, and commercial catalogs

ContextForge, the official MCP Registry, and Composio address *discovery, routing, federation, and (in some cases) governance of connectors that already exist*. Composio's documented Connect path exposes meta-tools over a large hosted catalog; someone still has to integrate or maintain those app tools. Registries list servers; they do not measure whether a listed tool is correct or safe. **A registry or gateway is not the Phase I research contribution.** If CAPFORGE later competes as a product in that layer, that is commercialization, not novelty of the transformation method.

### LLM tool-learning (Gorilla, ToolLLM, AnyTool)

These papers study whether language models can *select and call* APIs that are already described (APIBench, ToolBench / RapidAPI). They document real failures (hallucinated calls, evaluation-protocol issues). CAPFORGE is not "another tool-using agent." It is about *producing* validated, permission-aware capabilities from software interfaces, then exposing them to *any* agent via MCP. Using an LLM inside the generator is an implementation choice and must be controlled ([experiment-design.md](experiment-design.md)). **LLM tool-use is not a novelty claim.**

## What CAPFORGE can credibly claim *if Phase I succeeds*

A defensible novelty claim is limited and empirical:

> A measured, fail-closed pipeline that treats **interface discovery** and **capability generation** as distinct, promotes operations to `verified` only after tests against the real application, classifies permission (with destructive false negatives as a hard safety metric), and exposes only policy-authorized tools through a shared engine with an auditable record — demonstrated on more than one interface architecture (CLI and at least HTTP or MCP), with published numerators and denominators.

That claim is **conditional on the experiments**. It is not true today: generated operations = 0, sandbox isolation is absent, and formal benchmark matrices do not yet exist.

Supporting design choices that are *distinctive but not by themselves sufficient for a novelty claim*: the Capability Specification IR, declared vs observed permission classes, hash-chained audit, and the explicit taxonomy in [taxonomy.md](taxonomy.md).

## What is not novel (do not claim)

- Parsing `--help` or `.help`.
- Writing an MCP server for a known tool or API.
- Translating OpenAPI (or gRPC reflection) into MCP tools.
- MCP gateways, brokers, or registries.
- Agent tool-learning, retrieval over API docs, or self-reflective tool agents.
- OS sandboxes (bubblewrap, nsjail, gVisor, seccomp, Landlock, rootless containers). These are evaluation *targets for adoption*, not inventions.
- Reverse engineering or hooking (REA, Frida, IDA, and related).
- Least-privilege policy engines or audit logs in the abstract.

## Honest competitive sentence for the pitch

Use wording in this spirit, not stronger:

Integration catalogs and MCP gateways route connectors that still have to be written or imported. OpenAPI-to-MCP generators already wrap structured API specs. Open projects write command-line harnesses or expose reverse-engineering tools to agents. Language models can be trained or prompted to call existing APIs. What remains weakly measured, among the sources reviewed, is whether *automatically derived* operations from heterogeneous interfaces are *correct*, *permission-classified under a fail-closed rule*, and *safe to expose* only after validation against the real application. That measured transformation is the proposed Phase I research.

If a reviewer names a system we have not opened, the correct response is to review it, not to insist the sentence above is exhaustive.

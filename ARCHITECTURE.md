# Architecture

CAPFORGE v0.1 is a **modular monolith**: three planes implemented as workspace packages, deployable as one process
(ADR-0001). Boundaries are typed by the Capability Specification (`@capforge/capability-spec`).

## Three planes

```mermaid
flowchart LR
  subgraph CP["Control Plane — The Forge"]
    UI["apps/forge<br/>Next.js dashboard"]
    API["apps/server<br/>Fastify API (127.0.0.1)"]
    REG["packages/registry<br/>file registry"]
  end
  subgraph EP["Execution Plane — The Engine (packages/engine)"]
    IN["intake<br/>resolve + sha256 pin"]
    INS["inspect<br/>probes → Evidence"]
    SYN["synthesize<br/>profile × evidence → map"]
    VAL["validate<br/>real-target cases"]
    CMP["compiler<br/>Capability Package"]
    H["Harness runtime<br/>policy · schemas · sandbox · audit"]
    SB["sandbox<br/>bubblewrap · seccomp · limits"]
    AUD[("audit JSONL<br/>hash chain")]
  end
  subgraph PP["Protocol Plane — The Bridge"]
    MCP["packages/bridge-mcp<br/>MCP server (SDK v2, stdio)"]
    FUT["CLI / SDK / REST generators<br/>(Planned)"]
    BRK["MCP client/broker<br/>(Planned)"]
  end
  SPEC{{"Capability Specification v0.1"}}
  ADP["adapters/jq<br/>adapter profile"]
  TGT["target application<br/>(/usr/bin/jq)"]
  AG["external MCP client / agent"]

  UI -- HTTP --> API
  API --> REG
  API --> IN --> INS --> SYN --> VAL --> CMP --> REG
  ADP --> SYN
  API -- REST invoke --> H
  AG -- "MCP stdio" --> MCP --> H
  H --> SB --> TGT
  H --> AUD
  SPEC -.types.- SYN & CMP & H & MCP & REG
```

| Plane | Owns | Does not own | Contract out |
| --- | --- | --- | --- |
| Control | user-facing API/UI, registry, orchestration of the forge pipeline | process execution, protocol framing | REST JSON (`docs/api/REST.md`) |
| Execution | everything that touches the target: intake, probes, harness, sandbox, policy, audit, validation, compilation | HTTP, MCP | `Harness.invoke(opId, input, ctx) → InvocationResult`; `CapabilityMap`; `LoadedPackage` |
| Protocol | MCP framing, tool registration, capability filtering, transports | authorization decisions, execution | MCP tools/resources mapped 1:1 from visible operations |

**Key rule:** every surface (MCP, REST, validation) calls the same `Harness.invoke`, so authorization, validation,
sandboxing and auditing cannot diverge (mandate §3.E/F).

## Forge pipeline (local CLI target)

```mermaid
sequenceDiagram
  participant C as Caller (API / demo)
  participant E as Engine
  participant T as Target binary
  C->>E: forgeLocalCli(profile)
  E->>E: intake: PATH → realpath → sha256
  E->>T: --version, --help (sandboxed)
  T-->>E: text → Evidence (observed) + option lines (derived)
  E->>E: synthesize: offer templates whose options were observed → status inferred
  loop validation cases
    E->>T: Harness.invoke (real execution)
  end
  E->>E: all cases pass → verified (+ validated evidence)
  E->>E: compile package + checksums
```

## Invocation path

1. Unknown operation → `UNKNOWN_OPERATION` (audited, denied).
2. Policy: granted? permission classes allowed? approval present for write/network/administrative/destructive? (deny by default)
3. Input size cap, Ajv validation against the operation's input schema.
4. Executable sha256 re-checked against the pin (cached by inode/size/mtime).
5. argv built from the template (each input is exactly one argv element; `--` before positional user input).
6. Sandbox run: bubblewrap with the executable's files only, workspace ro/rw by permission class, no network unless `network`, seccomp, prlimit; no shell, minimal env, timeout, output cap. Refused if the sandbox is unavailable.
7. Result mapping → optional artifact sink (no overwrite, safe names) → output schema validation.
8. Audit record (always, including denials and failures).

## Capability Specification (summary)

Defined in `packages/capability-spec/src/index.ts`; JSON Schemas in `specs/capability-specification/schemas/`.
Documents: `CapabilityMap` (target identity, evidence, observed options, operations, not-exposed features, limitations),
`Operation` (id, permissions, side effects, approval, input/output JSON Schema, CLI execution, failure modes, status,
confidence, evidence ids, compatibility), `AdapterProfile`, `ValidationReport`, `PackageManifest`, `AuditRecord`.
Discovery statuses: `verified`, `inferred`, `inaccessible`, `unsupported`. Evidence kinds: `observed`, `derived`,
`inferred`, `declared`, `validated`.

## Extension points

| Extension | Today | Planned |
| --- | --- | --- |
| Target adapters | `AdapterProfile` (declarative) in `adapters/*` | generated profiles; more execution kinds (HTTP API, MCP server, library) |
| Analysis engines | built-in help/version probes | `engines/*` providers (REA via MCP), see `engines/README.md` |
| Execution providers | bubblewrap (Linux, required by default), process (dev opt-out only) | nsjail, gVisor, Landlock, rootless Podman (ADR-0013) |
| Protocol surfaces | MCP stdio, REST | Streamable HTTP + OAuth, generated CLI, TS/Python SDKs |
| Registry backends | filesystem | SQLite/PostgreSQL index, remote/private registries |

See also: [THREAT_MODEL.md](THREAT_MODEL.md), [docs/architecture/](docs/architecture/README.md), [ADRs](docs/adr/README.md).

# CAPFORGE Capability Specification (CCS) 0.1.0

Intermediate representation shared by all planes. JSON Schemas: [schemas/](schemas/) (generated, `pnpm docs:render`).

## Documents
- **CapabilityMap** — `specVersion`, `target` (TargetIdentity), `generatedAt`, `generator`, `evidence[]`, `observedOptions[]`, `operations[]`, `notExposed[]`, `limitations[]`.
- **Operation** — `id` (namespaced, e.g. `jq.eval`), `title`, `description`, `permissions[]` ⊆ {read, write, execute, network, administrative, destructive}, `sideEffects[]`, `requiresApproval`, `input`/`output` (JSON Schema 2020-12), `execution` (CliExecution), `failureModes[]` (stable codes), `status` ∈ {verified, inferred, inaccessible, unsupported}, `confidence` ∈ [0,1], `evidence[]` (ids), `compatibility`.
- **Evidence** — `id`, `kind` ∈ {observed, derived, inferred, declared, validated}, `summary`, `source` (method, argv, stream, content sha256), `excerpt`, `collectedAt`.
- **AdapterProfile**, **ValidationCase**, **ValidationReport**, **PackageManifest**, **AuditRecord**.

## Semantics
- Status is assigned from evidence, never asserted: synthesis yields `inferred` (0.6); passing all validation cases for an operation yields `verified` (0.95); failing any yields `inferred` (0.3); missing prerequisites yield `unsupported` entries in `notExposed`; deliberately excluded features are `inaccessible`.
- Operations whose permissions include write/network/administrative/destructive always require approval, regardless of `requiresApproval`.
- `CliExecution.argv` tokens: `literal`, `input` (one argv element), `flag` (boolean input → flag), `named-args` (object → repeated `flag key value`). There is no token that concatenates strings or invokes a shell.

# Architecture notes

The canonical overview with Mermaid diagrams is [../../ARCHITECTURE.md](../../ARCHITECTURE.md). Decisions: [../adr](../adr/README.md).

## Plane contracts (v0.1, in-process TypeScript)

| From → To | Contract | Defined in |
| --- | --- | --- |
| Control → Execution | `forgeLocalCli(profile, {outDir})`, `compilePackage`, `loadPackage`, `new Harness({map, policy, audit})` | `packages/engine/src/{forge,compiler,harness}.ts` |
| Protocol → Execution | `harness.visibleOperations()`, `harness.invoke(opId, input, {principal, channel, approved})` → `InvocationResult` | `packages/engine/src/harness.ts` |
| Execution → isolation | `ExecutionProvider.run(SandboxRequest) → SandboxResult` | `packages/engine/src/interfaces.ts` |
| Execution → analysis | `AnalysisEngine.analyze(target, profile) → {evidence, observedOptions}` | `packages/engine/src/interfaces.ts` |
| Everything | Capability Specification documents | `packages/capability-spec`, `specs/` |

Extraction rule: a boundary becomes a process/network boundary only when a measured requirement demands it (isolation of
untrusted execution is the first expected case — the Engine's `ExecutionProvider` is the seam).

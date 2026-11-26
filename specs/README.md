# Specifications

| Spec | Version | Normative source |
| --- | --- | --- |
| [Capability Specification](capability-specification/README.md) | 0.1.0 | `packages/capability-spec/src/index.ts` (Zod); JSON Schemas generated into `capability-specification/schemas/` |
| [Package format](package-format/README.md) | capforge.metamatrixlabs/v0.1 | `packages/engine/src/compiler.ts` |
| [Execution contracts](execution-contracts/README.md) | 0.1 | `packages/engine/src/{harness,sandbox,policy}.ts` |
| [MCP integration](mcp-integration/README.md) | 0.1 | `packages/bridge-mcp` |

The code is normative; these documents explain it. A test keeps the generated JSON Schemas in sync.

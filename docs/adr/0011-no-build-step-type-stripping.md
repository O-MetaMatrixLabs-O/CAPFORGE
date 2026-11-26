# 0011. Run TypeScript sources directly via Node type stripping

- Status: Accepted
- Date: 2026-11-26

## Decision
Workspace packages export `src/*.ts` directly. Node ≥ 22.18 strips types natively, so `node packages/bridge-mcp/src/bin/capforge-mcp.ts`
runs without a build. `tsconfig` enforces `erasableSyntaxOnly`, `verbatimModuleSyntax` and `.ts` import specifiers so
code stays strippable. `tsc --noEmit` is the type gate.

## Alternatives considered
tsc/tsup builds per package (more moving parts, stale `dist/` risk); `tsx` loader (extra dependency).

## Consequences
- No enums, namespaces or parameter properties.
- Publishing to npm (Planned) will add a build that emits JS + `.d.ts`; until then packages are `private`.

# 0001. Three planes as packages in one deployable (modular monolith)

- Status: Accepted
- Date: 2026-11-26

## Context
The mandate defines Control (Forge), Execution (Engine) and Protocol (Bridge) planes with clear boundaries, and explicitly
asks to avoid unnecessary microservices and to run locally (including Raspberry Pi-class hardware).

## Decision
Each plane is a workspace package with a typed public API; planes communicate through the Capability Specification
types (`@capforge/capability-spec`) and in-process calls:

- Control plane: `apps/server` (Fastify API), `apps/forge` (Next.js UI), `packages/registry`.
- Execution plane: `packages/engine` (intake, inspection, synthesis, harness runtime, policy, audit, validation, compiler).
- Protocol plane: `packages/bridge-mcp` (MCP server); future CLI/SDK/REST generators live here.

Dependency direction is enforced by package dependencies: `capability-spec ← engine ← {registry, bridge-mcp} ← apps`.
The Bridge never executes processes itself; it calls `Harness.invoke`.

## Alternatives considered
- Separate services per plane (gRPC/HTTP between them): premature; adds deployment, auth and failure modes with no measured need.
- Single package: blurs boundaries and makes later extraction harder.

## Consequences
- One process to run and test; boundaries remain extractable (the Engine is the first candidate, as an isolated worker, once container sandboxes land — see ADR-0007).
- The dashboard talks to the API over HTTP, so it can be deployed separately already.

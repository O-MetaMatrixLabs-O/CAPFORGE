# 0009. Harnesses are declarative operation specs interpreted by one runtime

- Status: Accepted
- Date: 2026-11-26

## Context
CLI-Anything's harnesses are agent-written Python programs per application. The mandate requires real application
interaction, typed I/O, validation, reproducibility, and "never automatically execute unknown generated code with
unrestricted host permissions".

## Decision
A "generated harness" in CAPFORGE is **data**: each operation in the Capability Specification declares an argv template
(`literal`, `input`, `flag`, `named-args` tokens), stdin mode, result mapping (`json-lines`, `text`+capture,
`exit-status`), optional artifact sink, limits, permission classes and JSON Schemas. A single reviewed runtime
(`Harness`) interprets it for every protocol surface.

Generation pipeline v0.1: adapter profile (declarative templates) + inspection evidence → synthesis offers only operations
whose required options were *observed* in the target's own help output → validation against the real binary promotes
operations to `verified`.

## Honest scope
v0.1 profiles are written by engineers (`adapters/jq`). Automatic profile generation from help/man pages, docs or REA
evidence (possibly LLM-assisted, always validated) is the M2 research objective. Generated profiles will be data checked
by the same schema and validation gates — never executable code.

## Alternatives considered
- Generate TypeScript/Python harness code per app: flexible but every artifact needs code review and sandboxing of the harness itself.
- Expose a raw "run command" tool: violates §3.E and least privilege.

## Consequences
Expressiveness is limited to what the token vocabulary supports; richer interaction (stateful sessions, file inputs in a
sandbox workspace, HTTP APIs) requires new execution kinds, each reviewed once.

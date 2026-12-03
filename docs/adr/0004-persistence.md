# 0004. Defer the relational database; file + JSONL state for v0.1

- Status: Accepted (revisit at milestone M2)
- Date: 2026-11-26

## Context
The mandate proposes SQLite (local) / PostgreSQL (hosted) with Drizzle. v0.1 state is: installed packages (immutable
directories), a registry index, append-only audit logs, and transient target records.

## Decision
- Registry: filesystem (`<home>/registry/index.json` + package directories), integrity-verified on install and load.
- Audit: append-only JSONL with a hash chain (ADR-0010).
- Targets in the API server: in memory (lost on restart; documented).
- Introduce SQLite via Drizzle ORM (Apache-2.0) when the first feature needs queries across entities (multi-project
  management, execution history search, user administration). PostgreSQL follows for hosted/multi-user deployments.

## Alternatives considered
- Add SQLite + Drizzle now: schema would be speculative; native `better-sqlite3` adds a compiled dependency; Node's built-in `node:sqlite` (loads without a warning on Node 24.22) is the preferred zero-dependency driver to evaluate first, but Drizzle support for it must be verified.
- PostgreSQL from day one: violates "runs on a workstation/Raspberry Pi with no extra services".

## Consequences
- Status matrix lists "Database" as **Deferred**, not done.
- Audit and package files are already portable and greppable; migration will import them.

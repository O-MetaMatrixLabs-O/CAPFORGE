# 0006. jq as the first-milestone target

- Status: Accepted
- Date: 2026-11-26

## Context
Mandate §14: choose a supported open-source application with a suitable local test environment and use real functionality.

## Decision
**jq** (https://jqlang.github.io/jq/, MIT), tested with jq 1.7.x.

## Rationale
- Real, widely used open-source application with a non-trivial language (filters, args, multiple outputs, error modes).
- Self-describing CLI (`--help`, `--version`) → inspection produces genuine evidence.
- Preinstalled on GitHub's Ubuntu runners and in most distributions → CI exercises the real binary, no mocks.
- Mostly side-effect-free: lets us demonstrate permission classes safely (read operations, plus one *write* operation
  implemented as a harness artifact sink requiring approval).
- Small, fast binary → executable hash pinning is cheap.

## Alternatives considered
- sqlite3: richer write/destructive semantics, but not installed on the dev box by default and its interactive shell complicates a first harness. Strong candidate for the second adapter (demonstrates destructive-operation gating on real data).
- pandoc: large binary, slower, GPL-2.0+ (fine to invoke, but heavier for CI).

## Consequences / limitations
- jq has no native destructive operations; destructive gating is tested at the policy layer, not end-to-end.
- The write operation's side effect is performed by CAPFORGE, not jq (documented in the profile).

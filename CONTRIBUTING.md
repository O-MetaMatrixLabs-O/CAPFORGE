# Contributing to CAPFORGE

Thanks for helping. CAPFORGE is pre-alpha and currently private; this guide also defines how the core team works.

## Ground rules

1. **Honesty over progress.** Never describe unimplemented behaviour as done. Update `docs/implementation-status.json`
   (then `pnpm docs:render`) in the same PR that changes a feature's status.
2. **Real targets.** Harness and validation tests run against the real application, not mocks of it.
3. **Security first.** No shell execution, no new permission class without an approval rule, no raw inputs in logs.
   Read [THREAT_MODEL.md](THREAT_MODEL.md) before touching `packages/engine`.
4. **Decisions are recorded.** Architectural choices get an ADR (`docs/adr/template.md`); notable work gets a journal entry
   (`docs/journal/ENGINEERING_JOURNAL.md`).

## Workflow

- Branch from `main`: `feat/…`, `fix/…`, `docs/…`, `chore/…`. Keep PRs small and reviewable.
- Conventional Commit messages (`feat(engine): …`).
- Sign off every commit (DCO): `git commit -s` — certifies the [Developer Certificate of Origin](https://developercertificate.org/).
- Before pushing: `pnpm lint && pnpm typecheck && pnpm test`.
- CI must be green; at least one maintainer review is required before merge. Generated code is reviewed like hand-written code.
- New runtime dependencies need a justification in the PR (license, maintenance, size, alternatives) and an update to
  `docs/research/LICENSING-AND-DEPENDENCIES.md`.

## Adding an adapter

1. Create `adapters/<name>` with an `AdapterProfile` (see `adapters/jq`).
2. Declare `requiresOptions` so synthesis only offers what inspection observes.
3. Classify every operation's permissions honestly; anything that writes, deletes, uses the network or administers must
   be `write`/`destructive`/`network`/`administrative`.
4. Exclude options that read host files or escape the sandbox, with reasons in `excludedOptions`.
5. Add validation cases covering success, failure codes and denials. Document limitations.
6. Ensure CI can install the target (or mark the adapter's tests to skip with a documented reason).

## Code style

Biome formats and lints (`pnpm format`). TypeScript must be erasable-syntax only (ADR-0011).

# Governance

## Ownership

CAPFORGE is owned and stewarded by **MetaMatrix Labs LLC**. The owner (Matthew Marinelli) has final say on product
direction, licensing, public releases, financial commitments and repository visibility.

## Roles

| Role | Responsibilities | Current holders |
| --- | --- | --- |
| Owner | Direction, approvals for releases/visibility/licensing/spend | MetaMatrix Labs LLC |
| Maintainers | Review/merge, ADR acceptance, security response | MetaMatrix Labs engineering (incl. AI engineering agents under owner supervision) |
| Contributors | PRs under Apache-2.0 + DCO | — |

## Decision making

- Day-to-day: maintainer review on PRs.
- Architecture: ADR proposed in a PR; accepted when a maintainer approves and no open objection remains after 3 business days (or owner decides).
- Actions that **always require explicit owner approval**: making the repository public, publishing packages, changing the license, accepting funding or signing agreements, deleting repositories or history, granting repository or account access.

## Engineering discipline (mandate §13)

**PR-only discipline, by convention.** `main` is changed only through reviewed pull requests with green CI. GitHub branch protection (required checks, no direct pushes) is not available on a private personal repository without a paid plan, so it is **not enabled** and nothing is enforced by the platform. This is a process rule, not a technical control; revisit if the repository becomes public or a paid plan is approved.

Feature branches, small PRs, CI (lint, typecheck, unit/integration/regression tests, dependency audit, SBOM), ADRs, a living
[engineering journal](docs/journal/ENGINEERING_JOURNAL.md) and [per-discipline task lists](docs/development/TASKS.md).

## Code ownership

| Area | Path | Owner discipline |
| --- | --- | --- |
| Capability Specification | `packages/capability-spec`, `specs/` | Architecture |
| Engine, sandbox, policy, audit | `packages/engine` | Systems + Security |
| MCP bridge | `packages/bridge-mcp` | Protocol |
| Registry | `packages/registry` | Platform |
| API / dashboard | `apps/` | Platform + UX |
| Adapters | `adapters/` | Integrations |
| Docs, whitepaper | `docs/` | Technical writing |
| Business, funding | `docs/business`, `docs/funding` | Product strategy / BD |

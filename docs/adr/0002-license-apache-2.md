# 0002. License CAPFORGE core under Apache-2.0

- Status: Accepted (confirmed by the owner on 2026-12-02)
- Date: 2026-11-26; owner confirmation 2026-12-02

## Context
CAPFORGE is intended as open-core infrastructure (mandate §10) and must not prematurely lock into a proprietary model.
License review: [docs/research/LICENSING-AND-DEPENDENCIES.md](../research/LICENSING-AND-DEPENDENCIES.md),
[docs/funding/I-commercialization-and-licensing.md](../funding/I-commercialization-and-licensing.md).

## Decision
Apache License 2.0 for the core repository, with a `NOTICE` file.

On 2026-12-02 the owner confirmed Apache-2.0 as the license for CAPFORGE core, after reviewing
the alternatives (MIT, AGPL / dual licensing, and source-available models). The decision stands;
publishing the repository remains a separate, owner-approved step.


## Rationale
- Compatible with every current dependency (MIT, ISC, BSD, Apache-2.0) and with the referenced projects (REA MIT, CLI-Anything Apache-2.0, MCP SDK v2 Apache-2.0).
- Explicit patent grant + patent-retaliation clause — material for infrastructure embedded by companies.
- Permissive license maximizes adoption by agent/tool builders, the primary early audience.
- Open-core remains possible: commercial features (hosted service, enterprise governance, private registries) can be developed in separate repositories under separate terms.

## Alternatives considered
- MIT: simpler but no patent grant.
- AGPL-3.0 / dual licensing: deters exactly the integrators CAPFORGE needs; requires a CLA to dual-license.
- BSL/FSL/Elastic-style source-available: not open source; conflicts with grant programs that require OSI licenses and with community expectations.

## Consequences
- Contributions are accepted under Apache-2.0 via DCO sign-off (see CONTRIBUTING.md); no CLA for now. A CLA would be needed only if MetaMatrix Labs later wants to relicense contributed code.
- Repository is private; publishing it is a separate, owner-approved decision.

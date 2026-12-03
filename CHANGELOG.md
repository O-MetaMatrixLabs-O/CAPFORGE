# Changelog

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versioning: [SemVer](https://semver.org/) (pre-1.0: minor = breaking).

## [Unreleased]

### Added
- sqlite3 adapter (`adapters/sqlite3`): intake and inspection of the real CLI (`-version`, `-help`, `.help`), seven operations across `read` / `write` / `schema` / `destructive` permission classes, workspace path confinement, fail-closed SQL classification (ADR-0012), validation against real sqlite3, native MCP exposure, and redacted audit records. Destructive operations require an explicit grant and approval token and are tested on a throwaway database copy.
- Capability Specification: `schema` permission class (approval-required); `json` result mode; `sql-ident` argv token; `execution.guards` for workspace paths and SQL class enforcement; optional additional inspection probes.
- Help parser support for sqlite3-style single-dash long options (`-readonly`, `-safe`, …).
- `capforge-mcp --workspace` for allow-listed database directories.

### Security
- Read operations open databases with `-readonly`, `-safe`, `-nofollow`, and `PRAGMA query_only=ON`.
- Multi-statement SQL, dot-commands, ATTACH, `load_extension`, and `VACUUM INTO` are rejected before spawn.
- Dependabot version updates (weekly, grouped npm and GitHub Actions) in addition to already-enabled alerts and security updates.
- CI secret scan with a version-and-checksum-pinned gitleaks binary over full git history, plus an optional local pre-commit hook. GitHub's native secret scanning and private vulnerability reporting are not available on this private personal repository; SECURITY.md now directs reports to a direct message to @O-MetaMatrixLabs-O until the repository is public (owner approval required). No security email is published yet.
- ADR-0002: owner confirmed Apache-2.0 on 2026-12-02.


## [0.1.0] — 2026-11-26

### Added
- Capability Specification v0.1 (`@capforge/capability-spec`): evidence, target identity, operations with permission classes, capability maps, adapter profiles, validation reports, package manifests, audit records; JSON Schema export.
- Engine: local-CLI intake with sha256 pinning; sandboxed `--version`/`--help` inspection with evidence; profile-guided synthesis; declarative harness runtime; deny-by-default policy with approval gates; hash-chained JSONL audit; validation against the real target; Capability Package compiler + integrity loader.
- jq adapter profile (4 operations, 15 validation cases).
- Native MCP server (`capforge-mcp`, MCP SDK v2, stdio) with capability filtering, structured output, annotations and resources.
- Local file registry; Fastify control-plane API; Next.js Forge Overview dashboard.
- CI: lint (Biome), typecheck, tests on Node 22/24, vertical-slice demo, dashboard build, `pnpm audit`, CycloneDX SBOM.
- Documentation: architecture, threat model, 11 ADRs, research (REA, CLI-Anything, MCP, licensing), whitepaper draft, business and funding research, roadmap, engineering journal.

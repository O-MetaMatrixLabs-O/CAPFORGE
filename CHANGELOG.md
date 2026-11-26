# Changelog

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versioning: [SemVer](https://semver.org/) (pre-1.0: minor = breaking).

## [Unreleased]

## [0.1.0] — 2026-11-26

### Added
- Capability Specification v0.1 (`@capforge/capability-spec`): evidence, target identity, operations with permission classes, capability maps, adapter profiles, validation reports, package manifests, audit records; JSON Schema export.
- Engine: local-CLI intake with sha256 pinning; sandboxed `--version`/`--help` inspection with evidence; profile-guided synthesis; declarative harness runtime; deny-by-default policy with approval gates; hash-chained JSONL audit; validation against the real target; Capability Package compiler + integrity loader.
- jq adapter profile (4 operations, 15 validation cases).
- Native MCP server (`capforge-mcp`, MCP SDK v2, stdio) with capability filtering, structured output, annotations and resources.
- Local file registry; Fastify control-plane API; Next.js Forge Overview dashboard.
- CI: lint (Biome), typecheck, tests on Node 22/24, vertical-slice demo, dashboard build, `pnpm audit`, CycloneDX SBOM.
- Documentation: architecture, threat model, 11 ADRs, research (REA, CLI-Anything, MCP, licensing), whitepaper draft, business and funding research, roadmap, engineering journal.

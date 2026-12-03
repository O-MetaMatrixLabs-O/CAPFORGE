# 0008. Capability Package layout; sha256 integrity now, signatures later

- Status: Accepted
- Date: 2026-11-26

## Decision
Package directory layout v0.1 (spec: [specs/package-format](../../specs/package-format/README.md)):
`manifest.yaml`, `capability-map.json`, `schemas/`, `tests/cases.json`, `validation/report.json`,
`security/permissions.json`, `mcp/server.json`, `documentation/README.md`, `checksums.json`.

Integrity: `checksums.json` lists the sha256 of every other file. Loading fails on any modified, missing or *unlisted*
file, or on symlinks. The manifest pins the target executable sha256; the harness refuses to run a different binary.
Compilation refuses non-empty output directories; files are created exclusively (`wx`).

The mandate's suggested `adapter/`, `cli/`, `sdk/` directories are not emitted yet because nothing generates them; they
will appear when those generators exist (no empty placeholders inside packages).

## Signing (Planned, M3)
`checksums.json` is the signing payload. Candidates: Sigstore (keyless, OIDC identity, transparency log) for public
packages; minisign/SSH signatures for offline/private registries. `integrity.signatures` is constrained to an empty array
in v0.1 so no unsigned package can claim to be signed.

## Consequences
Integrity detects accidental or third-party modification *after* compilation; it does not authenticate the publisher
until signing lands.

# Capability Package format (apiVersion `capforge.metamatrixlabs/v0.1`)

See [ADR-0008](../../docs/adr/0008-package-integrity-and-signing.md).

```
<package>/
  manifest.yaml              PackageManifest: metadata, target pin (name, version, sha256, license), operations summary, file index
  capability-map.json        CapabilityMap
  schemas/<op>.input.json    per-operation JSON Schemas
  schemas/<op>.output.json
  tests/cases.json           ValidationCase[] (re-runnable against the target)
  validation/report.json     ValidationReport from the real target
  security/permissions.json  permissions, approval, side effects, limits per operation
  mcp/server.json            template for serving with `capforge serve` (use `capforge mcp-config` for real paths)
  documentation/README.md    generated reference
  checksums.json             { algorithm: sha256, files: { path: digest } } — every other file
```

Loading rules: every listed file must exist with a matching digest; any unlisted file or symlink is rejected; the manifest
and capability map must agree on the executable pin. `integrity.signatures` must be empty in v0.1.
Not yet emitted: `adapter/`, `cli/`, `sdk/` (no generators exist yet).

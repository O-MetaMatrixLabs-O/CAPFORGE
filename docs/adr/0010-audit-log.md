# 0010. Hash-chained JSONL audit log with digests, not payloads

- Status: Accepted
- Date: 2026-11-26

## Decision
Every invocation attempt — allowed, denied, failed — appends one `AuditRecord` (schema in capability-spec) to a JSONL file:
`seq`, timestamp, principal, channel (`mcp`/`rest`/`validation`/…), operation, permission classes, decision + reason,
approval flag, `inputSha256`, target name + executable pin, **redacted argv** (caller-supplied elements replaced by
`<input:name sha256:…>`), outcome (ok, error code, exit code, duration, `outputSha256`), `prevHash`, `hash` =
sha256(canonical JSON of the record without `hash`). `verifyAuditChain` detects edits, deletions and reordering.
Files are created with mode 0600; appends are serialized per log instance.

## Limits
Tamper-*evident*, not tamper-proof: an attacker with write access can rewrite the whole chain. Planned: periodic anchoring
of the head hash (signed checkpoint or external log), log rotation, and multi-process locking. Inputs rejected by the MCP
SDK's own schema validation (before the CAPFORGE handler) are not audited — tracked as an issue.

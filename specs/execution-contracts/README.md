# Execution contracts 0.1

`Harness.invoke(operationId, input, { principal, channel, approved? }) → InvocationResult`

```
InvocationResult = { ok: true,  output, auditId, durationMs }
                 | { ok: false, error: { code, message }, auditId }
```

Order of checks: operation exists → policy (grant, permission classes, approval) → input size → input schema →
executable pin → argv/stdin construction → sandbox execution → result mapping → artifact sink → output schema → audit.

Stable error codes: `UNKNOWN_OPERATION`, `NOT_GRANTED`, `PERMISSION_CLASS_DENIED`, `APPROVAL_REQUIRED`, `INPUT_TOO_LARGE`,
`INVALID_INPUT`, `TARGET_INTEGRITY`, `TIMEOUT`, `OUTPUT_LIMIT`, `PROCESS_FAILED`, `OUTPUT_PARSE_ERROR`,
`OUTPUT_CONTRACT_VIOLATION`, `SINK_UNAVAILABLE`, `ARTIFACT_EXISTS`, `SINK_FAILED`.

Sandbox guarantees of the default `process` provider: `no-shell`, `minimal-env`, `scratch-cwd`, `timeout`, `rlimits`
(Linux with prlimit). Not guaranteed: `no-network`, `fs-readonly`.

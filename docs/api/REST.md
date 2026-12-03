# Control-plane REST API (v0.1)

Base URL `http://127.0.0.1:4317`. JSON in/out. **No authentication** — loopback only. Errors: `{ "error": { "code", "message" } }`.

| Method & path | Body | Result |
| --- | --- | --- |
| `GET /api/health` | — | `{status, service, version, sandbox: {mode, available}}`; `mode` is `required` (default) or `off` (`CAPFORGE_SANDBOX=off`, development only) |
| `GET /api/status` | — | implementation status matrix (`docs/implementation-status.json`) |
| `GET /api/adapters` | — | installed adapter profiles |
| `POST /api/targets` | `{"adapter":"jq"}` | 201: runs intake → inspection → synthesis → validation; returns target summary. Only installed adapters are accepted (404 `ADAPTER_NOT_FOUND`) |
| `GET /api/targets` / `GET /api/targets/:id` | — | summaries / full capability map + validation report (in-memory; lost on restart) |
| `POST /api/targets/:id/package` | — | 201: compiles a package and installs it into the registry (safe to call in parallel: each gets its own version). Response is the registry entry plus `workspace`, the directory the package's operations serve; for `sqlite3` it is seeded once with `demo.db`. To query your own database over REST, copy it into that directory |
| `GET /api/packages` / `GET /api/packages/:name` | — | registry entries / manifest + capability map + validation |
| `POST /api/packages/:name/operations/:op/invoke` | `{"input":{…}}` | 200 `{ok:true, output, auditId, durationMs}`; 403 policy denial (`NOT_GRANTED`, `PERMISSION_CLASS_DENIED`, `APPROVAL_REQUIRED`); 404 unknown op; 422 execution/validation failure (including `FILTER_DENIED` for blocked jq module constructs, and `SANDBOX_UNAVAILABLE` / `SANDBOX_FAILED` when the OS sandbox is required but cannot run: nothing was executed). A body containing `approved` is rejected with 400 `APPROVAL_NOT_SUPPORTED` |
| `GET /api/audit?limit=50` | — | `{total, chain:{valid}, records:[…newest first]}` (REST channel log) |

Client errors use the same shape with stable codes: 400 `INVALID_JSON` (malformed or empty JSON body), 400 `INVALID_REQUEST` (schema violation), 413 `BODY_TOO_LARGE` (over 1 MB), 415 `UNSUPPORTED_MEDIA_TYPE` (anything but `application/json`), 404 `NOT_FOUND` (unknown route). Anything else unexpected is 500 `INTERNAL` with no details. SQL failures come back as 422 with `SQL_REJECTED` (policy; the message says why) or `SQL_ERROR` (SQLite could not prepare the statement).

REST permission classes are limited by `CAPFORGE_REST_ALLOW` (default `read`).

**Approval:** REST has no approval flow. Operations that need approval (write, schema, network, administrative, destructive, or `requiresApproval`) always fail with 403 `APPROVAL_REQUIRED` over REST, even when their permission class is allowed, because the API is unauthenticated and cannot trust a caller-supplied approval. Use the MCP server with operator `--approve` for those operations until a real approval flow exists (Planned).

# Control-plane REST API (v0.1)

Base URL `http://127.0.0.1:4317`. JSON in/out. **No authentication** — loopback only. Errors: `{ "error": { "code", "message" } }`.

| Method & path | Body | Result |
| --- | --- | --- |
| `GET /api/health` | — | `{status, service, version}` |
| `GET /api/status` | — | implementation status matrix (`docs/implementation-status.json`) |
| `GET /api/adapters` | — | installed adapter profiles |
| `POST /api/targets` | `{"adapter":"jq"}` | 201: runs intake → inspection → synthesis → validation; returns target summary. Only installed adapters are accepted (404 `ADAPTER_NOT_FOUND`) |
| `GET /api/targets` / `GET /api/targets/:id` | — | summaries / full capability map + validation report (in-memory; lost on restart) |
| `POST /api/targets/:id/package` | — | 201: compiles a package and installs it into the registry |
| `GET /api/packages` / `GET /api/packages/:name` | — | registry entries / manifest + capability map + validation |
| `POST /api/packages/:name/operations/:op/invoke` | `{"input":{…}}` | 200 `{ok:true, output, auditId, durationMs}`; 403 policy denial (`NOT_GRANTED`, `PERMISSION_CLASS_DENIED`, `APPROVAL_REQUIRED`); 404 unknown op; 422 execution/validation failure (including `FILTER_DENIED` for blocked jq module constructs). A body containing `approved` is rejected with 400 `APPROVAL_NOT_SUPPORTED` |
| `GET /api/audit?limit=50` | — | `{total, chain:{valid}, records:[…newest first]}` (REST channel log) |

REST permission classes are limited by `CAPFORGE_REST_ALLOW` (default `read`).

**Approval:** REST has no approval flow. Operations that need approval (write, schema, network, administrative, destructive, or `requiresApproval`) always fail with 403 `APPROVAL_REQUIRED` over REST, even when their permission class is allowed, because the API is unauthenticated and cannot trust a caller-supplied approval. Use the MCP server with operator `--approve` for those operations until a real approval flow exists (Planned).

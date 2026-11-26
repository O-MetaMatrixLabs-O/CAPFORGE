# Deployment hardening checklist

Any deployment other than a single-user workstation is blocked until every item is done (tracked in ROADMAP M3/M4):

- [ ] API authentication and per-principal authorization
- [ ] Isolated execution provider (bubblewrap or rootless container) with network denied by default
- [ ] Signed packages verified on install
- [ ] Audit log anchoring and rotation
- [ ] TLS termination; MCP over Streamable HTTP with OAuth
- [ ] Resource quotas / rate limiting per principal
- [ ] LGPL compliance or removal of `sharp` in images
- [ ] Backup/restore of registry and audit state
See [../../DEPLOYMENT.md](../../DEPLOYMENT.md).

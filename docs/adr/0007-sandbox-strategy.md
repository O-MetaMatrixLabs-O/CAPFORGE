# 0007. Process-level sandbox now, pluggable isolation providers next

- Status: Accepted; the "Next (Planned, M3)" section is superseded by [ADR-0013](0013-os-sandbox-bubblewrap.md) (2026-12-03)
- Date: 2026-11-26

## Context
CAPFORGE executes untrusted software with agent-supplied inputs (THREAT_MODEL.md). Docker/Podman are not available on
every target host (including the development box) and add heavy dependencies for a first slice.

## Decision (v0.1 — implemented in `packages/engine/src/sandbox.ts`)
- `spawn` with `shell: false` and argv arrays only; executable must be an absolute, pre-resolved path whose sha256 matches the intake pin.
- Fresh empty working directory per call, deleted afterwards; `HOME`/`TMPDIR` point there.
- Minimal environment (`PATH`, `HOME`, `LANG`, `LC_ALL`, `TMPDIR`) — no inherited secrets.
- Wall-clock timeout (SIGKILL), stdout/stderr byte caps, input size cap.
- On Linux with `prlimit(1)`: address-space limit, CPU seconds, `nofile=64`, no core dumps.
- Adapter profiles exclude options that read host files (`--from-file`, `-L`, `--slurpfile`, `--rawfile` for jq).

## Not provided (explicitly)
Network egress blocking, filesystem read isolation, syscall filtering, UID separation. A target that is itself malicious
can read files readable by the CAPFORGE user and use the network.

## Next (Planned, M3) — superseded
Implemented on 2026-12-03 as the bubblewrap provider; see ADR-0013. Original text:

An `ExecutionProvider` interface with implementations: `process` (current), `bubblewrap`/user namespaces (Linux, no
daemon, Pi-friendly, `--unshare-net`, read-only binds), `docker`/`podman` (rootless, `--network none`, read-only rootfs,
seccomp default). Policy chooses the provider per permission class (e.g. `network`/untrusted targets require a container).

## Consequences
Until M3, CAPFORGE must only be pointed at trusted, adapter-profiled binaries; the API's intake is restricted to installed
adapter profiles for that reason.

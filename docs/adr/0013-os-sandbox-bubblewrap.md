# 0013. OS sandbox for every target process: bubblewrap first, fail closed

- Status: Accepted
- Date: 2026-12-03
- Supersedes: the "Next (Planned, M3)" part of [ADR-0007](0007-sandbox-strategy.md). ADR-0007's process-level
  controls (no shell, argv arrays, hash-pinned executable, scratch cwd, minimal env, timeout, output cap, prlimit) stay;
  they now run *inside* the OS sandbox.

## Context
CAPFORGE runs third-party binaries (jq, sqlite3, later arbitrary CLIs) with inputs chosen by an AI agent. Up to v0.1
the only isolation was process hygiene: a target could read any file the CAPFORGE user can read, write anywhere that
user can write, use the network, and run other programs. The 2026-12-03 audit showed a concrete case: jq's module
system (`import "x" as $x {search:"/dir"}`) reads host `.json` files from a `read`-class operation. A filter guard closed
that one path; it is not isolation. To experiment safely with real tools we need an OS-level boundary that holds even
when an adapter profile or a guard is wrong.

Constraints: no daemon or root service; must work on a developer laptop, a CI runner, and a small ARM board (Raspberry
Pi); nothing paid; must be testable in GitHub Actions; fail closed.

## Options considered

| Option | Isolation | Needs | Fit | Notes |
| --- | --- | --- | --- | --- |
| **bubblewrap (bwrap)** | User/mount/pid/net/ipc/uts/cgroup namespaces, empty root with explicit binds, seccomp via fd, cap drop, `--disable-userns`, `--die-with-parent`, `--new-session` | Unprivileged user namespaces (or setuid bwrap); one small C binary (`apt install bubblewrap`) | **Chosen.** Starts in milliseconds, no daemon, packaged on Debian/Ubuntu/Fedora/Arch/Raspberry Pi OS, used by Flatpak | Does not do resource limits or seccomp generation itself; we add prlimit and our own BPF |
| nsjail | Namespaces + seccomp (Kafel policy language) + cgroups + rlimits in one tool | Build from source on most distros (not in Debian stable main); protobuf config | Good later candidate for stricter profiles (cgroup memory/pids, allowlist seccomp) | Heavier to install; cgroup features need delegated cgroups |
| gVisor (runsc) | User-space kernel: syscalls are served by the Sentry, not the host kernel | OCI runtime (Docker/Podman) or `runsc do`; platform support on ARM is narrower | Best answer to "kernel attack surface"; candidate provider for untrusted/network targets | Performance overhead, more moving parts; `runsc do` needs root or rootless setup we have not tried |
| Rootless Podman/Docker | Namespaces + default seccomp allowlist + cgroups v2 + read-only rootfs + `--network none` | Container runtime, images, subuid/subgid setup | Natural for targets that already ship as images | Per-call startup cost (hundreds of ms+), image management, a daemon for Docker |
| Landlock + seccomp (in-process, no namespaces) | Unprivileged filesystem access control (Landlock ABI ≥ 1, kernel ≥ 5.13; network rules ABI ≥ 4, kernel ≥ 6.7) + syscall filter | Kernel support; a small helper to apply rules before `exec` (Node cannot do it in-process) | Good fallback where user namespaces are disabled; complements bwrap | No pid/ipc isolation; would need a native helper binary |
| macOS `sandbox-exec` / App Sandbox | Seatbelt profiles | macOS only; `sandbox-exec` is deprecated | Possible future provider | Not attempted |

## Decision
1. **Abstraction.** `ExecutionProvider` (`packages/engine/src/interfaces.ts`) is the only way the harness, inspection and
   the SQL `EXPLAIN` classifier start a target process. Providers declare `guarantees` (`no-shell`, `minimal-env`,
   `timeout`, `output-cap`, `resource-limits`, `fs-minimal`, `no-network`, `pid-isolation`, `seccomp`). Each call
   returns a `SandboxReport` (provider, isolated, network, seccomp, mounts) that is written to the audit record.
   nsjail, gVisor or Landlock providers plug in behind the same interface.
2. **bubblewrap provider** (`packages/engine/src/sandbox/bwrap.ts`). Per call:
   - empty root; read-only binds of exactly the executable, its ELF interpreter and its transitive `DT_NEEDED`
     libraries (parsed statically from the ELF headers in `sandbox/elf.ts`, never by running `ldd`), the same for
     `prlimit`, and the C.UTF-8 locale. No `/etc`, no `/bin/sh`, no coreutils, no home directory;
   - `--proc /proc`, `--dev /dev`, a 64 MiB tmpfs at `/tmp` (cwd and HOME);
   - `--unshare-all --unshare-user` (network shared back only for the `network` permission class), `--disable-userns`,
     `--cap-drop ALL`, `--die-with-parent`, `--new-session`, `--clearenv` plus a fixed environment;
   - a classic seccomp-BPF filter (`sandbox/seccomp.ts`, generated in-process, no libseccomp) that returns EPERM for
     51 syscalls on x86_64, 48 on aarch64 (iopl, ioperm, uselib do not exist on arm64; verified on a Raspberry Pi 5) (ptrace, process_vm_*, bpf, perf_event_open, userfaultfd, io_uring, keyrings, mount/namespace calls,
     kexec, modules, reboot, clock setters, handle opens, chroot, personality…), refuses the x32 ABI and kills foreign
     architectures;
   - `prlimit` *inside* the sandbox: address space, CPU seconds, 64 open files, no core dumps and at most 32 processes.
     RLIMIT_NPROC must be set inside the new user namespace: set outside it counts every process the host user owns
     (we hit this: bwrap failed with "Creating new namespace failed" on a box where the user had 141 processes);
   - `--json-status-fd`: if bwrap never reports a child pid, the call fails with `SANDBOX_FAILED` and nothing ran.
3. **Policy per call** (`Harness.sandboxScope`): the workspace directory is mounted only for operations that have a
   workspace path guard; read-only unless the operation has a `write`, `schema`, `administrative` or `destructive`
   class (which reach execution only after policy + approval). Network only for the `network` class. The SQL
   `EXPLAIN` probe sees the database directory read-only.
4. **Fail closed, everywhere.** The sandbox is required by default on every platform. If bwrap is missing, the platform
   is not Linux, the executable is not a 64-bit little-endian ELF, `prlimit` is missing, or the sandbox does not start,
   the call is refused with `SANDBOX_UNAVAILABLE` / `SANDBOX_FAILED` and audited with `note: "refused: nothing was
   executed"`. There is no automatic fallback.
5. **Dev opt-out.** `CAPFORGE_SANDBOX=off` (or `--no-sandbox` on `capforge-mcp`) selects the unsandboxed `process`
   provider. It prints a WARNING on stderr, `/api/health` reports `sandbox.mode: "off"`, and every audit record carries
   `sandbox: {provider: "process", isolated: false}`. Off by default.

## Verified vs assumed
Verified (2026-12-03):
- Debian 13 (trixie), kernel 6.12 x86_64, bubblewrap 0.12.0, util-linux prlimit: full test suite and the escape corpus
  (`tests/sandbox/escape.test.ts`) pass; the corpus also shows each attack *succeeding* with the sandbox off.
- seccomp: `ptrace(PTRACE_TRACEME)` returns EPERM inside, 0 outside (python3 ctypes probe in the corpus); `unshare` and
  `keyctl` manually checked to return EPERM.
- x86_64 syscall numbers checked against `/usr/include/x86_64-linux-gnu/asm/unistd_64.h`; aarch64 numbers checked
  against `/usr/include/asm-generic/unistd.h` (test `tests/sandbox/policy.test.ts`).
- GitHub Actions `ubuntu-24.04`: verified by CI on this PR (see the PR for the run), after relaxing
  `kernel.apparmor_restrict_unprivileged_userns`.

Assumed / not tested:
- **aarch64 (Raspberry Pi 4/5 with a 64-bit OS):** table checked against headers only; never run on ARM hardware.
- **32-bit ARM (armhf Pi OS) and other architectures:** unsupported. The ELF reader rejects non-64-bit binaries, so the
  sandbox refuses (fail closed). Use the dev opt-out at your own risk.
- **macOS / Windows:** no provider. Every call is refused unless the sandbox is switched off.
- musl-based distros (Alpine), NixOS-style library layouts, and binaries that `dlopen` plugins: not tested; libraries
  loaded with `dlopen` are not discovered and will be missing inside the sandbox (the call fails, it does not escape).
- Hosts where unprivileged user namespaces are disabled (`kernel.unprivileged_userns_clone=0`, hardened kernels, some
  containers): bwrap cannot start, calls fail with `SANDBOX_FAILED`.

## Consequences
- Targets cannot see host files, the network, other processes or other binaries, and cannot write outside an
  explicitly writable workspace. Guards such as the jq module filter remain as defence in depth.
- New targets that need data files (e.g. Python's stdlib, `/etc/ssl`) must declare them; the provider has
  `extraReadOnly` for that, but no adapter uses it yet.
- Residual risks (see THREAT_MODEL.md): the host kernel is still the boundary (seccomp is a denylist, not an
  allowlist); the sandbox runs as the same host uid; no cgroup memory/IO/pids accounting beyond rlimits; the `network`
  class shares the host network unfiltered; a TOCTOU window exists between the executable hash check and the bind
  mount; non-Linux hosts have no sandbox.

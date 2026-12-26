# 0014. Windows: no OS sandbox yet; research notes and direction

- Status: Superseded in part by [ADR-0015](0015-windows-sandbox-appcontainer.md) (2026-12-16: AppContainer + Job Object first
  slice implemented). The research notes below are kept as written; statements that "nothing is built" describe 2026-12-03.
- Date: 2026-12-03
- Relates to: [ADR-0013](0013-os-sandbox-bubblewrap.md)

## Context
The project owner prioritises Windows compatibility ahead of macOS. ADR-0013 implemented the OS sandbox with bubblewrap,
which exists only on Linux. On Windows (and macOS) CAPFORGE therefore refuses to run any target unless the operator passes
`--no-sandbox` / `CAPFORGE_SANDBOX=off`, which is loud and audited and runs targets as plain processes with the user's
permissions. This ADR records what a real Windows sandbox could look like. **It is research notes from documentation and
general knowledge. No prototype exists, none of it was run on Windows, and no claim below should be read as verified.**

What *was* verified on Windows: the CLI, the engine's path handling, the unsandboxed `process` provider and the two-target
demo run on a GitHub `windows-latest` runner with the sandbox off (see the CI job and the PR). That says nothing about
isolation.

## Options

| Option | What it gives | What it needs | Fit for CAPFORGE |
| --- | --- | --- | --- |
| **AppContainer** (Low Box token, optionally LPAC) | Per-process isolation: no network unless the `internetClient` capability is present; file access only where the AppContainer SID is granted in the object's ACL, intersected with the user's rights; Low integrity level; isolation from other apps' processes/windows. This is what Chromium builds its renderer sandbox on (restricted token + low integrity + AppContainer) | Win32 `CreateProcess` with `PROC_THREAD_ATTRIBUTE_SECURITY_CAPABILITIES` (a native call: Node has no API for it, so a small native helper or addon is required), ACL edits on the executable, its libraries and the workspace, cleanup of those ACLs afterwards | **Best fit for per-call isolation.** Closest analogue of the bwrap design (no network, only granted files, no inherited secrets). Open questions: how to grant read access to exactly the target's DLLs (the AppContainer can already read parts of System32), ACL grants on a user's workspace are a mutation of the host filesystem, and the helper becomes security-critical code |
| **Job Objects** | Resource limits (memory, active process count, CPU time), kill-on-close (the analogue of `--die-with-parent`), UI restrictions | `CreateJobObject` / `AssignProcessToJobObject` (native) | Good *complement* for limits and teardown; **not** a filesystem or network boundary on its own |
| **Restricted tokens / low integrity** | Drops privileges and SIDs, blocks writes to higher-integrity objects | Native token APIs | Useful hardening layered under AppContainer; weaker alone |
| **Windows Sandbox** (disposable lightweight VM) | Strong isolation: a separate OS instance, discarded afterwards. `wsb.exe` (Windows 11 24H2 with the Store version of Windows Sandbox) can start a sandbox, share a host folder read-only or writable, and execute a command | Windows 10/11 Pro, Enterprise or Education with virtualisation enabled; not available on Home. Per Microsoft's documentation `wsb exec` returns only an exit code (no stdout/stderr), needs an active user session (`wsb connect`) for the logged-in user, and startup is far slower than a process spawn | Poor fit for per-call execution (seconds per call, no output capture, edition limits). Possibly useful for an "analyse an untrusted binary" workflow later |
| **WSL2 + bubblewrap** | The existing Linux sandbox, unchanged, inside a WSL2 distribution | WSL2 installed; CAPFORGE (and the targets) run inside Linux; Windows tools are out of scope | **Pragmatic today for Linux targets** (jq, sqlite3 have Linux builds). Not a Windows-native answer, and unverified here |
| **Docker Desktop / Hyper-V isolation, rootless Podman** | Container or VM boundary, network none | Container runtime and images | Same trade-offs as ADR-0013's container option, plus Docker Desktop licensing for some organisations |
| Third-party tools (Sandboxie-Plus, etc.) | Process sandboxes | External software, licences | Not evaluated |

## Direction (not a commitment)
1. Keep the current behaviour: on Windows every target call is refused unless `--no-sandbox`. The CLI says so up front
   (`capforge doctor`, preflight, `mcp-config` note) and Windows CI runs with the sandbox off, labelled as such.
2. For a Windows user who needs isolation now, the documented route is to run CAPFORGE inside **WSL2** (Linux sandbox).
   This is a suggestion, untested by us.
3. If a native Windows provider is built, prototype **AppContainer + Job Object** behind the existing `ExecutionProvider`
   interface: a small, reviewed native helper that creates the AppContainer profile, grants the minimum ACLs (read on the
   executable and its dependencies, read or read/write on the workspace), starts the process with no capabilities (network
   only for the `network` class), puts it in a Job Object with memory/process/CPU limits and kill-on-close, captures
   stdout/stderr, and removes the ACL grants afterwards. It must fail closed like the bwrap provider and ship with an escape
   corpus equivalent to `tests/sandbox/` that runs on a Windows CI runner.
4. Known gaps to answer before claiming anything: the same-user risk (ACL grants are user-level objects), cleanup after a
   crash, DLL search path behaviour, handling of shim executables (Chocolatey installs `.exe` shims that launch the real
   tool), and whether GitHub's Windows runners allow the AppContainer APIs used.

## Consequences
- Windows support today means "runs, with isolation explicitly off". Documentation and the status matrix say so.
- A Windows sandbox is **Planned**, not in development.

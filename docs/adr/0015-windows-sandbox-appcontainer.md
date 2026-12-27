# 0015. Windows OS sandbox: per-run AppContainer + Job Object (first slice)

- Status: Accepted (first slice implemented; gaps below are open)
- Date: 2026-12-16
- Relates to: [ADR-0013](0013-os-sandbox-bubblewrap.md) (Linux sandbox), [ADR-0014](0014-windows-sandbox-research.md) (research
  this follows)

## Context
ADR-0014 recommended prototyping AppContainer + Job Object behind the existing `ExecutionProvider` interface. Until now
every target call on Windows was refused unless the operator switched the sandbox off. The project owner prioritises
Windows over macOS.

## Decision
On Windows the default execution provider is `appcontainer` (`packages/engine/src/sandbox/appcontainer.ts`). Linux keeps
bubblewrap unchanged; macOS keeps refusing (`SANDBOX_UNAVAILABLE`). The opt-out (`CAPFORGE_SANDBOX=off`,
`--no-sandbox`) is unchanged.

**Helper.** The Win32 calls Node cannot make go through one small C# program,
`packages/engine/src/sandbox/windows/capforge-winsandbox.cs`. It is compiled on first use by the `csc.exe` of .NET
Framework 4.x (in `%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319`, part of Windows 10/11), so the repository holds
no binary and there is no new dependency or paid tool. The compiled helper is cached as
`~/.capforge/sandbox-helper/capforge-winsandbox-<hash>.exe` (or `$CAPFORGE_HOME/sandbox-helper`), where the hash covers the
source and the compiler path. It is written in C# 5 because that is what this compiler accepts.

**One call, step by step.**
1. Node creates a scratch directory (the target's working directory) and a separate control directory for the helper's
   status file. The control directory is never granted to the target, so the target cannot forge the status.
2. The helper creates a **fresh AppContainer profile per call** (`CAPFORGE.Run.<16 hex>`). The process token is Low
   integrity with **no capabilities**. A call whose operation holds the `network` permission class gets exactly one
   capability, `internetClient`.
3. ACL grants for the run's AppContainer SID: read/execute on the executable (and on its real path if it is a link) and on
   `extraReadOnly` paths; read or modify on each workspace mount, following its mode; modify on the scratch directory.
   A read-only grant is skipped when the file's ACL already lets ALL APPLICATION PACKAGES (S-1-15-2-1) read and execute it,
   as for System32. Those files usually belong to TrustedInstaller, so they could not be changed anyway (this was the first
   CI failure).
4. A Job Object is created with:
   - at most `SANDBOX_MAX_PROCESSES` (32) active processes, the same number bwrap uses;
   - a per-process committed-memory limit (`maxMemoryBytes`);
   - a job-wide user-mode CPU-time limit (`cpuSeconds`);
   - kill-on-close and die-on-unhandled-exception;
   - all eight basic UI restrictions;
   - no breakaway.
5. The target is created **suspended** in the AppContainer with `CreateProcess` and `PROC_THREAD_ATTRIBUTE_SECURITY_CAPABILITIES`.
   Only the three standard handles are inherited (`PROC_THREAD_ATTRIBUTE_HANDLE_LIST`). The target is assigned to the job
   and only then resumed. If any step fails, nothing is resumed.
6. The helper enforces the wall-clock timeout itself by terminating the job, so grandchildren die too. Node keeps a
   backstop timer (timeout + 15 s).
7. Afterwards the job is terminated and closed, the grants are removed, and the profile is deleted. If the helper was killed
   before it could clean up (for example on the output cap), Node runs the helper's `--cleanup` mode.

**Environment.** The minimal Windows environment of the `process` provider, plus `LOCALAPPDATA`. Without
`LOCALAPPDATA`, `CreateProcess` fails with `ERROR_ENVVAR_NOT_FOUND` (203) when it sets up the AppContainer; this was the
second CI failure.

**Fail closed.** Each of the following throws `SANDBOX_UNAVAILABLE` or `SANDBOX_FAILED`, and the target never runs
unsandboxed:
- not Windows;
- no `csc.exe`;
- the helper does not compile or cannot be started;
- any stage fails: profile, grant, job, launch, assign;
- the status file does not show that the target started.

**Audit.** Every execution records `sandbox.provider: "appcontainer"`, `isolated: true`, `seccomp: false`, the mounts,
and a note on what it does not hide. The provider declares the guarantees `no-shell`, `minimal-env`, `scratch-cwd`,
`timeout`, `rlimits` and `no-network`. It deliberately does **not** claim `fs-minimal`, `fs-readonly`, `pid-isolation` or
`seccomp`.

**CLI.**
- `capforge doctor` and the preflight of `forge`, `serve` and `demo` start the sandbox once (`cmd.exe /d /c exit 0`) and
  refuse with the reason if it does not work.
- `doctor` warns when a target is found but does not run inside the sandbox.
- The dashboard's environment check reports whether `csc.exe` was found.

## Verification (what was actually run)
Everything below was run **only on GitHub's `windows-latest` runner** (Windows Server 2025 Datacenter 10.0.26100, image
`windows-2025-vs2026`, x64, Node 24, as the runner's administrator account), in CI on PR #14. Nothing was run on a Windows
10/11 desktop, on ARM64, as a standard (non-admin) user, with Node 22 on Windows, or under AppLocker/WDAC policies.

`tests/sandbox/windows-escape.test.ts` contains 17 cases. On Windows in CI it refuses to skip. Where it is safe, it repeats
the attempt with the sandbox off, and that repeat must succeed, so a missing sandbox cannot pass ("teeth"). The cases check
that the target:
- **runs and is observable:** output and exit code are captured and the sandbox report is correct; stdin passes through.
- **cannot read or write outside its grants:** it cannot read a planted secret in the user profile or list that directory
  (teeth); it cannot write outside its directories (teeth).
- **uses its own directories correctly:** it writes into its scratch directory, which is then removed. A read-only mount
  is readable and not writable, and a writable mount is writable. ACL grants are gone from the executable and the
  workspace afterwards (checked with `icacls`).
- **has no network unless granted:** it cannot reach a TCP server on 127.0.0.1 (teeth). It gets no HTTPS response from the
  internet without the network class and does get one with `network: true`.
- **does not inherit the caller's environment.**
- **is held by the job limits:**
  - A 40-deep chain of nested `cmd.exe` fails and a 10-deep chain works (teeth: unsandboxed, 40 works).
  - The memory limit stops a 768 MiB allocation under a 256 MiB limit (teeth).
  - The CPU-time limit ends a busy loop long before the wall-clock timeout.
  - On timeout, a background grandchild that holds the output pipe is killed too: the call returns in about 3 s instead of
    waiting for the backstop.
- **fails closed:** a missing executable or mount is `SANDBOX_FAILED`.
- **known gap, asserted so it stays visible:** it can still read `System32\drivers\etc\hosts`.

Platform-independent unit tests run on Linux and Windows (`packages/engine/src/appcontainer.test.ts`):
- command-line quoting round-trips through the `CommandLineToArgvW` rules;
- the grant plan;
- status-file parsing, which never trusts a partial or forged file;
- provider selection and guarantees;
- the refusal off Windows.

The C# source was also compiled locally with Mono `mcs -langversion:5` as a syntax check. That does not exercise any Win32
call.

On PR #14 the CI step that ran `capforge demo` with the sandbox on was informational, and jq validation failed 16 of 16
cases because the Chocolatey shim could not start the real `jq.exe`. Since the Chocolatey shim resolution below
(PR #18), that step gates the job. On PR #18 the sandboxed demo passed: jq 16/16 and sqlite3 17/17 validation cases
against the real executables under `C:\ProgramData\chocolatey\lib`, and 10/10 demo checks, with every execution
audited as isolated. `doctor` with the sandbox required reported jq and sqlite3 as ok, at their real paths.

## Chocolatey shims and adjacent DLLs (2026-12-27)
**Problem.** `C:\ProgramData\chocolatey\bin\jq.exe` is a ShimGen shim, a small .NET program. It checks that its
target exists and then starts it. The target (`..\lib\jq\tools\jq.exe`) was not granted, so inside the
AppContainer the shim stopped with `Cannot find file at '..\\lib\jq\tools\jq.exe'`.

**Resolution, without running the shim.** `packages/engine/src/sandbox/chocolatey-shim.ts` reads the target path from
the shim's .NET user-string heap (#US). A file counts as a shim only if it is in a `bin` directory that has a sibling
`lib` directory, is a .NET assembly, and contains the ShimGen literals: the is-GUI flag, the target path, `'"'`, `' '`,
the baked-in command, and the `Cannot find file at '<path>' (` message naming the same path. The literal order differs
between compilers. The first version assumed the order produced by Mono `mcs` and did not recognise the real shims on
the runner, which are produced by the .NET Framework compiler; the parser now finds the sequence by content.

The target is resolved relative to the shim's directory, as the shim itself does. It is accepted only if it exists, is
an `.exe` or `.com`, and its real path is inside the sibling `lib` directory. A recognised shim that fails any of these
checks, or that carries a baked-in command, is refused: intake fails with `INTAKE_SHIM_UNRESOLVED`, and the sandbox
fails with `SANDBOX_FAILED`. Nothing falls back to running the shim.

**Pinning.** Intake replaces the shim with the real executable before hashing, so a newly forged package pins the path
and sha256 of the program that actually runs. The AppContainer provider resolves shims again at launch, so packages
that were pinned to a shim before this change still run. Those older packages pin only the shim's hash, not the real
executable's, until they are forged again.

**Adjacent DLLs.** `packages/engine/src/sandbox/pe-imports.ts` reads the import and delay-load import tables of the
executable, and of each DLL it finds, and grants read/execute on the imported DLLs that sit in the executable's own
directory. The grants are removed after the call like the others. DLLs loaded at run time with `LoadLibrary` are not
discovered. The executable's directory is not granted as a whole, and nothing under ProgramData is granted broadly.

**Environment.** Once jq ran inside the sandbox, its "environment is minimal" validation case failed because the target
saw `LOCALAPPDATA`, which the helper needs. Removing `LOCALAPPDATA` from the target's environment block was tried and
made `CreateProcess` fail with error 203, so the target needs it too; that change was reverted. The validation case now
allows `LOCALAPPDATA`, which is a folder path, not a credential.

## Concurrency safety and crash-leftover cleanup (2026-12-27)
**ACL serialization.** Reading, modifying and writing a DACL is not atomic, so two concurrent calls that grant or revoke
their own SIDs on the same executable, DLL or mount could overwrite each other's change. The helper now performs every
grant (including the check whether ALL APPLICATION PACKAGES already has read access), every revoke, the backstop
`--cleanup` and the sweep's revokes while holding a named mutex, `Global\CAPFORGE.WinSandbox.Acl.v1`. If a global
mutex cannot be created, it uses `Local\CAPFORGE.WinSandbox.Acl.v1`, which only serializes within one logon session.
If the mutex exists but cannot be opened, the call fails closed. If the holder of the mutex dies, Windows marks it
abandoned and the next waiter acquires it (`AbandonedMutexException`); this is safe because each change re-reads the
current DACL. A waiter gives up after 120 s and the call fails closed. Each call still only adds or removes ACEs for its
own per-run SID.

**Helper cache.** Concurrent first runs compile into separate temporary directories. The result is published with a hard
link, which fails if the destination already exists, so a later build never replaces a helper that another process may be
executing. Where hard links are not supported, it falls back to rename only if no non-empty helper exists yet.

**Names.** Each call gets a profile name with 16 random hex digits and scratch and control directories from `mkdtemp`.

**Leases.** Before the helper is started, and therefore before the profile is created or any ACL is changed, the Node side
writes `<state>/sandbox-leases/<profile>.json` (`<CAPFORGE_HOME>/sandbox-leases`, otherwise `~/.capforge/sandbox-leases`).
The write goes to a temporary file in the same directory, is flushed, and is renamed into place. The lease records the
profile name, every path the helper may grant, the scratch and control directories, the Node process id and its creation
time, and the creation time of the lease. Before it creates the profile, the helper adds its own process id and creation
time to the lease; if it cannot, the call fails closed. After the call, the lease is deleted only when the helper (or the
backstop cleanup) reported that cleanup finished and the scratch and control directories were removed. Otherwise it stays
for a later sweep.

**Sweep.** The helper's `--sweep --lease-dir DIR` mode reads each lease. A lease is live if its Node owner is still the
same running process, or if the recorded helper is. If the helper had not recorded itself yet, the sweep looks for a
running `capforge-winsandbox` process whose command line names the profile, and treats the lease as live if it cannot
tell. For a dead lease it derives the AppContainer SID from the profile name (so this works even if the helper died right
after creating the profile), removes that SID's ACEs from the recorded paths that still exist, deletes the profile
(already deleted is fine), removes the scratch and control directories only if their names are CAPFORGE temporary
directory names, and deletes the lease last. A lease that fails to clean stays for the next sweep. Malformed lease files
are reported and left alone.

The sweep runs before a sandboxed call when the lease directory contains any lease file (otherwise it costs one directory
listing), and in `capforge doctor` on Windows, which reports how many leftovers it removed, how many leases belong to
running calls, and any failures.

**Verification.** On the PR #19 run of the GitHub `windows-latest` runner (Windows Server 2025, x64, administrator):
- 8 concurrent sandboxed calls sharing `cmd.exe` and one writable mount all succeeded with their own output, and
  afterwards neither the executable nor the mount had a per-run SID ACE, and no lease remained.
- A simulated crashed call was created with the helper's test-support mode `--grant-only`, which creates the profile and
  grants access and then exits without cleanup. Its lease named a process that had exited. After the sweep, the SID was
  gone from the target file, the profile folder under `%LOCALAPPDATA%\Packages` was gone, the scratch and control
  directories and the lease were removed, and a control lease owned by the live test process, with its directory, was
  untouched.
- A normal call left no lease, and `doctor` reported no lease files.
- The Windows job: 513 tests passed, 35 skipped; the Windows sandbox corpus has 23 cases, all passing. Linux (Node 22 and
  24): 524 passed, 24 skipped.

**Limits that remain.**
- Not tested: a real crash (killing Node and the helper mid-call), the abandoned-mutex path, concurrent helper builds,
  and calls from different logon sessions or users.
- If Node dies while its helper keeps running, the lease stays until the helper exits and cleans up itself, or until a
  later sweep finds both dead.
- Leases are per state directory. A process with a different `CAPFORGE_HOME` does not see another directory's leases.
- The sweep removes only what the lease records. Grants are recorded as planned, which is a superset of what was applied.
- Process creation time protects against pid reuse. If a creation time cannot be read, the process is assumed alive, so
  a leftover can stay longer but a running call is not cleaned up.
- Still verified only on the CI runner as administrator.

## Gaps (open; none of these is done)
- **Filesystem is not minimal.** Everything Windows grants to ALL APPLICATION PACKAGES stays readable: the Windows
  directory, System32, Program Files, and parts of the registry (HKLM). This is the main difference from bwrap's empty
  root. LPAC (less-privileged AppContainer), which drops ALL APPLICATION PACKAGES, is the candidate next step. It needs
  explicit grants for the system DLLs a target loads.
- **The host's ACLs are changed during a call.** Grants are written to the executable's and the workspace's ACLs and then
  removed.
  - **Permission.** This needs permission to change those ACLs (WRITE_DAC). A standard user usually lacks it for tools
    installed machine-wide outside Program Files (for example under `C:\ProgramData\chocolatey\lib`), so such tools fail
    closed for that user. This is untested as a non-admin user.
  - **Crash residue and concurrency** are addressed as described below (2026-12-27), with the limits listed there.
- **Chocolatey shims: resolved, with limits.** Ordinary ShimGen shims are resolved as described above. Not covered:
  shims with a baked-in command (refused), shims whose target is outside the sibling `lib` directory (refused), and
  other launchers such as `.cmd` shims. A package pinned to a shim before this change keeps pinning the shim only.
  Whether a standard user can grant the real executable under `C:\ProgramData\chocolatey\lib` is still untested.
- **DLLs next to the executable: partly done.** Imported and delay-loaded DLLs next to the executable are granted (see
  above). DLLs loaded at run time with `LoadLibrary`, and DLLs in other directories, are not discovered.
- **Node.js as a target cannot start child processes inside the sandbox.** In CI, `child_process.spawn` from a sandboxed
  `node.exe` hung when stdio pipes were used, and `detached` spawns failed with `EPERM`. It was not caused by the job's
  UI restrictions: removing them changed nothing, so they were restored. The root cause is not established; a plausible
  suspect is libuv's named pipes in the AppContainer namespace. Native targets that spawn children work (nested
  `cmd.exe`).
- **Network.**
  - Without the `network` class there is no network, including loopback.
  - With it, the target gets `internetClient` only: internet egress with no allowlist, no private-network
    (`privateNetworkClientServer`) access, and no loopback.
  - There is no per-host egress control (the same gap as on Linux).
- **No syscall filter.** There is no seccomp equivalent. Win32k lockdown, other process mitigation policies, and the
  child-process restriction attribute are not applied yet.
- **Limits differ from Linux.**
  - Memory is committed memory per process, where prlimit `--as` limits address space.
  - CPU is user-mode time for the whole job, where Linux limits it per process.
  - There is no open-file limit like prlimit `--nofile`.
- **Environment.** Microsoft documents that Windows points an AppContainer process's `LOCALAPPDATA`/`TEMP`/`TMP` at the
  profile's own folder. Our tests do not check this, so a target's temporary files may land there rather than in the
  scratch directory. Both are removed after the call.
- **Helper cache.** The cache is writable by the same user. That is the same same-user trust boundary as the rest of
  CAPFORGE (ADR-0014), but there is no signature check on the cached helper.
- **Policies.** Machines with AppLocker or WDAC may block an executable compiled into the user profile. The sandbox then
  fails closed. This is untested.
- **UI restrictions are applied, but untested.** All eight basic job UI restrictions are set (clipboard, global atoms,
  desktop switching, system parameters, display settings, exit windows, handles). No test checks that they take effect.
  They were removed once during debugging, on the wrong guess that they caused the Node child-process failure above.
  Removing them changed nothing, so they were restored in the next commit.
- **Audit-log file lock on Windows (fixed here, outside the sandbox).** Creating the lock file while another process is
  deleting it fails on Windows with `EPERM` rather than `EEXIST`. The lock treated that as fatal, and one CI run of this
  PR failed that way in `audit-concurrency.test.ts`. The lock now retries `EPERM`/`EACCES` on Windows until its timeout.
- **Internet-dependent test.** The "internet with `network: true`" case needs outbound HTTPS from the runner. One CI run
  failed with no HTTP response. If that happens again, the test now also runs the request unsandboxed and prints both
  results, so a runner without internet can be told apart from a sandbox failure. It still fails either way; the cause of
  that one failure was not established.
- **macOS** still has no sandbox.

## Consequences
- On Windows the sandbox is now required by default and actually starts on the CI runner. Tool calls that previously were
  always refused (without `--no-sandbox`) now run isolated when the target is reachable inside the AppContainer, and they
  are refused with a reason when it is not.
- jq and sqlite3 installed through Chocolatey run inside the Windows sandbox on the CI runner (PR #18). The Windows CI
  job now runs the sandboxed demo as a gating step, and still also runs the demo with `--no-sandbox`.
- No separate Windows CI job was added. The existing `windows-latest` job runs the corpus inside `pnpm test` and a doctor
  self-check, which keeps Windows minutes (billed at 2x on this private repository) to one job per run.

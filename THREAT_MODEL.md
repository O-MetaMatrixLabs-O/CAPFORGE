# Threat Model

Version 0.2.0 (2026-12-03, OS sandbox added: ADR-0013). Method: STRIDE-informed asset/boundary analysis. Scope: the code in this repository at v0.1.
Re-review at every milestone and whenever a new execution kind, transport or target type is added.

## Assets

Host filesystem and credentials of the CAPFORGE operator · integrity of target executables · capability packages ·
audit log integrity · agent/LLM context (tool descriptions and results) · availability of the host.

## Trust boundaries

```mermaid
flowchart LR
  A["MCP client / agent<br/>(untrusted input, may be prompt-injected)"] -->|stdio JSON-RPC| B["Bridge"]
  U["Dashboard user / REST caller<br/>(loopback only, unauthenticated)"] -->|HTTP| S["Control API"]
  B --> H["Harness + Policy"]
  S --> H
  H -->|"argv, stdin (bubblewrap sandbox)"| T["Target binary<br/>(untrusted code)"]
  P["Capability package / adapter profile<br/>(untrusted data unless signed)"] --> H
  T -->|"stdout/stderr (untrusted data)"| H
```

## Threats and controls

| # | Threat (mandate §5) | Vector | Implemented controls (v0.1) | Residual risk / planned |
| --- | --- | --- | --- | --- |
| T1 | Arbitrary code / command injection | Agent input reaching a shell | No shell anywhere (`spawn(shell:false)`), argv templates, each input = one argv element, `--` before positional input, `--arg` names regex-checked, flag tokens schema-restricted | Target-specific interpreters (e.g. the jq language) still evaluate caller programs. jq's module system is a filesystem-read path (`import`/`include` load any readable `.json`/`.jq` file; found by the 2026-12-03 audit), so a harness `jqFilter` guard rejects `import`, `include`, `modulemeta`, `get_search_list` and `input_filename` outside string literals. Since 2026-12-03 the bubblewrap sandbox is the real boundary: the target sees no host files, so the same `import` fails even with the guard removed (escape corpus). The guard stays as defence in depth; profile review is required for every interpreter target |
| T2 | Malicious generated harness | Generated code executed on host | Harnesses are declarative data (ADR-0009); one reviewed runtime | Profile generation (M2) must keep the same data-only constraint |
| T3 | Malicious repositories / binaries | Untrusted target executes during inspection or invocation | Probes are fixed (`--version`, `--help`); every target process (probes, tools, the SQL EXPLAIN probe) runs in the bubblewrap sandbox (ADR-0013): empty root with only the executable and its ELF libraries bound read-only, no network, private pid/ipc/uts/mount/user namespaces, cap-drop ALL, no nested user namespaces, seccomp denylist, prlimit (address space, CPU, 64 fds, 32 processes), new session, die-with-parent. Fail closed (`SANDBOX_UNAVAILABLE`/`SANDBOX_FAILED`). API intake still restricted to installed adapter profiles | The host kernel remains the boundary: a kernel bug reachable through allowed syscalls escapes (seccomp is a denylist, not an allowlist; gVisor/allowlist profile is future work). Same host uid outside the user namespace. Linux x86_64 verified; aarch64 untested on hardware; Windows: per-run AppContainer + Job Object (ADR-0015, first slice): no network or loopback without the `network` class, only granted paths writable, process/memory/CPU limits, kill-on-close; files readable by ALL APPLICATION PACKAGES (System32, Program Files) stay readable, host ACLs are changed during a call, no syscall filter; tested on the GitHub runner only. macOS/32-bit have **no sandbox** and refuse to run unless `CAPFORGE_SANDBOX=off`, which removes all of this. Still review unknown binaries before pointing CAPFORGE at them |
| T4 | Unauthorized filesystem access | File-reading options, path inputs, artifact names | Host-file options excluded by profile; jq filters cannot use modules or search paths (harness guard); artifact sink: name regex, no `..`, fixed directory, exclusive create, 0600; sqlite3 database paths confined to an allow-listed workspace (relative safe segments, no symlinks, `-nofollow`); bubblewrap: no host filesystem except the bound executable/libs, workspace mounted only for workspace-guarded ops, read-only unless the op is an approved write/schema/administrative/destructive one, writes elsewhere land in a per-call 64 MiB tmpfs | Inside a writable workspace a target can modify any file there (not only the named database). `VACUUM INTO` is rejected because destination confinement is not implemented. The dev opt-out (`CAPFORGE_SANDBOX=off`) removes filesystem isolation. |
| T5 | Network exfiltration | Target or tool uses network | Network namespace unshared for every class except `network` (sandboxed targets have only a loopback interface of their own); `network` class requires approval; jq has no network builtins | The `network` class shares the host network with no egress filtering (no allowlist proxy yet). Opt-out mode has full network |
| T6 | Credential exposure | Env vars inherited; secrets in logs | Minimal env (5 vars; bwrap `--clearenv`), host `/proc` of other processes not visible (pid namespace); audit stores digests and redacted argv, never raw input/output; log files 0600 | stderr excerpts (≤2 KB) are returned to the caller and may echo input |
| T7 | Resource exhaustion | Runaway filters, huge output/input, fork bombs | Timeout + SIGKILL of the whole sandbox (`--die-with-parent`), output cap, input cap, prlimit address space/CPU/nofile and 32 processes inside the user namespace, 64 MiB tmpfs; Fastify body limit 1 MB | No cgroup accounting (memory is per-process address space, not total; no IO limit); no concurrency limit / rate limiting yet |
| T8 | Destructive operations | Agent invokes write/schema/destructive ops | Permission classes (including `schema`); deny-by-default grants; write/schema/network/administrative/destructive always need per-call approval or operator pre-approval; ungranted tools are not registered in MCP; sqlite3 statements are classified fail-closed (ADR-0012) and must match the operation's allowed classes; read ops use `-readonly` and `PRAGMA query_only=ON` | In-band human approval (MCP elicitation) Planned. **REST has no approval flow:** the API is unauthenticated, so it cannot trust anything the caller says about approval. It refuses operations that need approval (`APPROVAL_REQUIRED`, 403) and rejects any request body containing `approved` (400 `APPROVAL_NOT_SUPPORTED`), so REST callers cannot approve their own requests (changed 2026-12-03; before that a caller-set flag was honoured). Approval is therefore only possible through operator pre-approval on the MCP server (`--approve`). `DELETE FROM t WHERE 1=1` is classified as write because a WHERE clause is present (syntactic, not semantic). |
| T9 | MCP tool poisoning | Malicious tool descriptions / results influencing the agent | Tool descriptions come from reviewed profiles, not from the target's output; results are structured and schema-validated; output schemas reject extra fields | Broker for third-party MCP servers (Planned) needs description pinning/diffing and allowlists |
| T10 | Prompt injection via target output | Target output contains instructions | Output returned as data (`structuredContent`); CAPFORGE never feeds output back into its own decisions | Agents must still treat results as untrusted; documented |
| T11 | Supply chain / dependency confusion | Malicious npm deps or lookalike projects | Few runtime deps; exact pins + lockfile (`--frozen-lockfile`); `pnpm audit` + SBOM in CI; GitHub Actions pinned by commit SHA; workspace packages scoped `@capforge/*` and `private`; REA identity verified against lookalikes | Package signing and provenance attestations Planned (ADR-0008) |
| T12 | Package tampering | Modified capability package | sha256 for every file, unlisted/missing files and symlinks rejected, manifest↔map pin consistency | No publisher authentication until signatures. A package whose map and `checksums.json` are both edited loads normally (demonstrated 2026-12-03: permissions rewritten, write tool exposed without approval), so **treat packages as trusted code** and serve only packages you forged |
| T13 | Target binary swap | `jq` replaced after intake | Executable sha256 re-verified before execution | TOCTOU window between the hash check and the bwrap bind mount remains (the bind is read-only, but a swap in between is not detected); copying the verified binary into the sandbox is future work |
| T14 | Privilege escalation | Unauthenticated API reachable remotely | API binds 127.0.0.1; refuses non-loopback bind unless `CAPFORGE_ALLOW_REMOTE=1`; REST allows `read` class only by default | No authN/authZ for the API yet; any local process can call it |
| T15 | Audit tampering / repudiation | Editing or deleting log lines | Hash chain (`verifyAuditChain`), every decision audited incl. denials; appends are file-locked and re-read the tail, so several processes can share one log; a corrupt tail refuses further appends | Chain can be fully rewritten by a writer; anchoring/signing Planned. The lock is advisory (cooperating local processes only). Calls rejected by the MCP SDK's schema check before our handler are not audited |
| T16 | Legal / authorization misuse | Analyzing or operating software without rights | Analysis (inspection) is separated from operation (invoke); licenses recorded in manifests | Explicit authorization records per target Planned |

| T17 | SQL class confusion / smuggling | Multi-statement SQL, comments, ATTACH, `.shell`, `load_extension`, EXPLAIN leftover | Fail-closed classification before spawn (lexer + SQLite EXPLAIN opcodes; read plans may write only to their own ephemeral cursors, any persistent write or write transaction is rejected); leftover detection does not rely on `node:sqlite` silently keeping the first statement; `-safe` as defense in depth; blocked function list | Not a complete formal verifier; unknown opcodes/keywords reject. Classification needs the target schema to exist for EXPLAIN. |
| T18 | Workspace path escape | `../`, absolute paths, `file:` URIs, `:memory:`, symlinks, `VACUUM INTO` | `resolveWorkspaceFile` allow-list; reject symlinks and URI/memory names; `-nofollow`; `VACUUM INTO` rejected | Intermediate-directory symlink races are mitigated by `realpath` of existing files and of parents for new files. Outside the workspace, writes are blocked by the sandbox (read-only or absent); the escape corpus checks symlinks out of the workspace. |

## Assumptions

The CAPFORGE operator account is trusted; the host OS is patched; adapter profiles in this repository are code-reviewed.

## Security testing

The sandbox escape corpus (`tests/sandbox/escape.test.ts`) runs hostile targets that try to read `/etc/passwd`, a planted
secret, `~/.ssh` and `/home`; write outside the workspace and into a read-only workspace; follow a workspace symlink;
reach a loopback and an external address; run `/bin/sh`, `id` and `python3`; read the environment and other processes
through `/proc`; fork-bomb; spin; flood output; call `ptrace`; and repeat the jq `import` leak with the filter guard
removed. Each must fail inside the sandbox and, where safe, is shown to succeed with the sandbox off.

Regression tests encode several controls: shell metacharacters (`sandbox.test.ts`, `harness.test.ts`), env minimization,
timeouts, output caps, memory limits, approval gates, artifact traversal, package tampering, executable pin mismatch,
audit-chain tampering, ungranted MCP tools, sqlite3 SQL class denials, workspace path traversal, and destructive MCP
grant/approval on a throwaway database copy. See [TESTING.md](TESTING.md).

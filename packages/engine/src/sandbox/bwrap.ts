/**
 * bubblewrap execution provider (ADR-0013). Every target process runs in fresh Linux namespaces with a filesystem
 * that contains only: the executable and the shared libraries it links (resolved statically from its ELF headers),
 * a private /proc, a minimal /dev, a size-capped tmpfs at /tmp (also cwd and HOME), and the workspace mounts the
 * harness asks for (read-only unless the operation is an approved write/schema/destructive one).
 *
 * Namespaces: user, mount, pid, ipc, uts, cgroup and network (network is shared only for the `network` class).
 * Also: --disable-userns (no nested user namespaces), --cap-drop ALL, --new-session (no TIOCSTI into the caller's
 * terminal), --die-with-parent, --clearenv with a fixed environment, a seccomp denylist (./seccomp.ts), and prlimit
 * resource limits applied *inside* the sandbox (address space, CPU seconds, open files, no core dumps, and a process
 * cap). The process cap has to be set inside the new user namespace: RLIMIT_NPROC set outside counts every process of
 * the host user, while inside it counts only the sandbox's own processes (Linux ≥ 5.14 per-namespace rlimit counts).
 * prlimit itself is therefore visible inside the sandbox; it cannot raise the hard limits it set.
 *
 * Fail closed: if bwrap is missing, the platform is not Linux, the ELF closure cannot be resolved, or the sandbox
 * does not come up, the call throws SANDBOX_UNAVAILABLE / SANDBOX_FAILED and nothing runs.
 */
import { existsSync, realpathSync, statSync } from "node:fs";
import {
  findPrlimit,
  prlimitArgs,
  type SandboxReport,
  type SandboxRequest,
  type SandboxResult,
  spawnCaptured,
} from "../sandbox.ts";
import { CapforgeError } from "../util.ts";
import { type ResolvedFile, resolveElfClosure } from "./elf.ts";
import { buildSeccompFilter } from "./seccomp.ts";

const BWRAP_CANDIDATES = ["/usr/bin/bwrap", "/bin/bwrap", "/usr/local/bin/bwrap"];
/** Upper bound for the private /tmp of one call. */
const TMPFS_BYTES = 64 * 1024 * 1024;
/** Maximum processes inside one sandbox (stops fork bombs without counting the host user's other processes). */
export const SANDBOX_MAX_PROCESSES = 32;
const LOCALE_DIRS = ["/usr/lib/locale/C.utf8", "/usr/lib/locale/C.UTF-8"];

export function findBwrap(): string | undefined {
  if (process.platform !== "linux") return undefined;
  // An explicit path must exist: a wrong CAPFORGE_BWRAP fails closed instead of falling back to another binary.
  const fromEnv = process.env.CAPFORGE_BWRAP;
  if (fromEnv !== undefined && fromEnv !== "")
    return fromEnv.startsWith("/") && existsSync(fromEnv) ? fromEnv : undefined;
  return BWRAP_CANDIDATES.find((p) => existsSync(p));
}

const closureCache = new Map<string, { key: string; files: ResolvedFile[] }>();

function elfClosure(executable: string): ResolvedFile[] {
  const st = statSync(executable);
  const key = `${st.ino}:${st.size}:${st.mtimeMs}`;
  const hit = closureCache.get(executable);
  if (hit?.key === key) return hit.files;
  const files = resolveElfClosure(executable);
  closureCache.set(executable, { key, files });
  return files;
}

export interface BwrapPlan {
  bwrap: string;
  args: string[];
  report: SandboxReport;
  seccomp: Buffer | null;
}

/** Build the bwrap argv for a request. Exposed for tests and for `--explain`-style inspection. */
export function planBwrap(req: SandboxRequest, bwrap: string): BwrapPlan {
  if (!req.executable.startsWith("/")) throw new Error("sandbox: executable must be an absolute path");
  const prlimit = findPrlimit();
  if (!prlimit) {
    throw new CapforgeError(
      "SANDBOX_UNAVAILABLE",
      "prlimit (util-linux) is required to apply resource limits inside the sandbox but was not found",
    );
  }
  const byPath = new Map<string, ResolvedFile>();
  for (const f of [...elfClosure(req.executable), ...elfClosure(prlimit)]) byPath.set(f.path, f);
  const files = [...byPath.values()];
  const seccomp = buildSeccompFilter();
  const args: string[] = [
    "--unshare-all",
    "--unshare-user",
    ...(req.network ? ["--share-net"] : []),
    "--disable-userns",
    "--die-with-parent",
    "--new-session",
    "--cap-drop",
    "ALL",
    "--hostname",
    "capforge-sandbox",
    "--clearenv",
    "--setenv",
    "PATH",
    "/usr/bin:/bin",
    "--setenv",
    "HOME",
    "/tmp",
    "--setenv",
    "TMPDIR",
    "/tmp",
    "--setenv",
    "LANG",
    "C.UTF-8",
    "--setenv",
    "LC_ALL",
    "C.UTF-8",
    "--proc",
    "/proc",
    "--dev",
    "/dev",
    "--size",
    String(TMPFS_BYTES),
    "--tmpfs",
    "/tmp",
  ];
  for (const f of files) args.push("--ro-bind", f.source, f.path);
  for (const dir of LOCALE_DIRS) if (existsSync(dir)) args.push("--ro-bind", realpathSync(dir), dir);
  for (const p of req.extraReadOnly ?? []) args.push("--ro-bind", realpathSync(p), p);
  const mounts: SandboxReport["mounts"] = [];
  for (const m of req.mounts ?? []) {
    const real = realpathSync(m.path);
    args.push(m.writable ? "--bind" : "--ro-bind", real, m.path);
    if (real !== m.path) args.push(m.writable ? "--bind" : "--ro-bind", real, real);
    mounts.push({ path: m.path, mode: m.writable ? "rw" : "ro" });
  }
  args.push("--chdir", "/tmp", "--unsetenv", "PWD");
  if (seccomp) args.push("--seccomp", "3");
  args.push("--json-status-fd", seccomp ? "4" : "3");
  args.push(
    "--",
    prlimit,
    ...prlimitArgs(req.limits),
    `--nproc=${SANDBOX_MAX_PROCESSES}`,
    "--",
    req.executable,
    ...req.args,
  );
  return {
    bwrap,
    args,
    seccomp,
    report: {
      provider: "bwrap",
      isolated: true,
      network: Boolean(req.network),
      seccomp: Boolean(seccomp),
      mounts,
    },
  };
}

/** Run one request inside bubblewrap. Throws SANDBOX_UNAVAILABLE / SANDBOX_FAILED instead of running unsandboxed. */
export async function runInBwrap(req: SandboxRequest): Promise<SandboxResult> {
  const bwrap = findBwrap();
  if (!bwrap) {
    throw new CapforgeError(
      "SANDBOX_UNAVAILABLE",
      process.platform === "linux"
        ? "the OS sandbox is required but bubblewrap (bwrap) is not installed; install it (apt install bubblewrap) " +
            "or, for development only, disable the sandbox with CAPFORGE_SANDBOX=off"
        : `the OS sandbox is required but is only implemented on Linux (this is ${process.platform}); for development ` +
            "only, disable it with CAPFORGE_SANDBOX=off",
    );
  }
  const plan = planBwrap(req, bwrap);
  const file = bwrap;
  const argv = plan.args;
  const r = await spawnCaptured(file, argv, {
    cwd: "/",
    env: { PATH: "/usr/bin:/bin", LANG: "C.UTF-8", LC_ALL: "C.UTF-8" },
    stdin: req.stdin,
    timeoutMs: req.limits.timeoutMs,
    maxOutputBytes: req.limits.maxOutputBytes,
    extraFds: plan.seccomp ? [plan.seccomp, "read"] : ["read"],
  });
  const status = r.extraOut[plan.seccomp ? 1 : 0] ?? "";
  // bwrap writes {"child-pid": N} once namespaces and mounts are set up and it is about to exec the target.
  const started = /"child-pid"/.test(status);
  if (!started && !r.timedOut && !r.outputLimitExceeded) {
    throw new CapforgeError(
      "SANDBOX_FAILED",
      `the sandbox did not start, nothing was executed: ${r.stderr.trim().slice(0, 500) || `bwrap exit ${r.exitCode}`}`,
    );
  }
  const { extraOut: _ignored, ...rest } = r;
  return { ...rest, effectiveArgv: [file, ...argv], resourceLimitsApplied: true, sandbox: plan.report };
}

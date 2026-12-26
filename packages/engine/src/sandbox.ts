/**
 * Process-level execution (the `process` provider) and the shared spawn helper used by every provider.
 *
 * The `process` provider enforces only what a plain child process can: no shell, absolute executable, fresh scratch
 * cwd, minimal environment, timeout, output caps and prlimit resource limits. It does NOT isolate the filesystem or
 * the network. It is used only when the operator explicitly disables the OS sandbox (`CAPFORGE_SANDBOX=off`,
 * `--no-sandbox`); the default is the bubblewrap provider in `./sandbox/bwrap.ts` (ADR-0013).
 */
import { type ChildProcess, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";

export interface SandboxLimits {
  timeoutMs: number;
  maxOutputBytes: number;
  maxMemoryBytes?: number | undefined;
  cpuSeconds?: number | undefined;
}

/** A host directory made visible inside the sandbox at the same absolute path. */
export interface SandboxMount {
  path: string;
  writable: boolean;
}

export interface SandboxRequest {
  /** Absolute path to the executable. Never resolved through a shell. */
  executable: string;
  args: readonly string[];
  stdin?: string | undefined;
  limits: SandboxLimits;
  /** Directories the target may see (workspace). Nothing else of the host filesystem is visible except its binary and libraries. */
  mounts?: readonly SandboxMount[] | undefined;
  /** Allow network access (only for operations with the `network` permission class). Default: no network. */
  network?: boolean | undefined;
  /** Extra read-only paths (e.g. data directories a target loads at runtime). Use sparingly. */
  extraReadOnly?: readonly string[] | undefined;
}

/** What isolation actually applied to one execution; recorded in the audit log. */
export interface SandboxReport {
  provider: string;
  /**
   * True only when an OS sandbox was in force: bubblewrap namespaces + minimal filesystem on Linux, a per-run
   * AppContainer + Job Object on Windows (see `note` for what that one does not hide).
   */
  isolated: boolean;
  network: boolean;
  seccomp: boolean;
  mounts: { path: string; mode: "ro" | "rw" }[];
  note?: string;
}

export interface SandboxResult {
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  outputLimitExceeded: boolean;
  durationMs: number;
  /** argv actually executed, including any prlimit / bwrap wrapper. */
  effectiveArgv: string[];
  resourceLimitsApplied: boolean;
  sandbox: SandboxReport;
}

const PRLIMIT_CANDIDATES = ["/usr/bin/prlimit", "/bin/prlimit"];
const SAFE_PATH = "/usr/local/bin:/usr/bin:/bin";

/**
 * Minimal environment for the unsandboxed `process` provider. Windows programs need SystemRoot to load system DLLs
 * and Winsock; TEMP/TMP point at the scratch directory. Nothing else is inherited.
 */
export function processEnv(workdir: string, platform: NodeJS.Platform = process.platform): NodeJS.ProcessEnv {
  if (platform === "win32") {
    const systemRoot = process.env.SystemRoot ?? process.env.SYSTEMROOT ?? "C:\\Windows";
    return {
      SystemRoot: systemRoot,
      PATH: `${systemRoot}\\System32;${systemRoot}`,
      TEMP: workdir,
      TMP: workdir,
      HOME: workdir,
      USERPROFILE: workdir,
    };
  }
  return { PATH: SAFE_PATH, HOME: workdir, LANG: "C.UTF-8", LC_ALL: "C.UTF-8", TMPDIR: workdir };
}

export function findPrlimit(): string | undefined {
  if (process.platform !== "linux") return undefined;
  return PRLIMIT_CANDIDATES.find((p) => existsSync(p));
}

/** prlimit arguments for the request's limits (address space, CPU, open files, no core dumps). */
export function prlimitArgs(limits: SandboxLimits): string[] {
  const out: string[] = [];
  if (limits.maxMemoryBytes) out.push(`--as=${limits.maxMemoryBytes}`);
  if (limits.cpuSeconds) out.push(`--cpu=${limits.cpuSeconds}`);
  out.push("--nofile=64", "--core=0");
  return out;
}

export interface CapturedRun {
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  outputLimitExceeded: boolean;
  durationMs: number;
  /** Text read from extra pipe fds (index 0 = fd 3 …) that were opened for reading. */
  extraOut: string[];
}

/**
 * Kill a child and, on Windows, its descendants. A Windows "shim" executable (Chocolatey installs one per tool) starts
 * the real program as a child, and `child.kill()` ends only the shim, leaving the real process running and holding the
 * output pipes open, so a timeout would never complete. `taskkill /T /F` ends the whole tree. No shell is involved.
 */
export function killTree(child: ChildProcess): void {
  if (process.platform === "win32" && child.pid !== undefined) {
    // taskkill ends the parent too; killing the parent first would orphan the descendants it must find.
    try {
      const tk = spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
      tk.on("error", () => child.kill("SIGKILL"));
      tk.on("close", (code) => {
        if (code !== 0) child.kill("SIGKILL");
      });
      return;
    } catch {
      /* fall through to the plain kill */
    }
  }
  child.kill("SIGKILL");
}

/**
 * Spawn without a shell, capture stdout/stderr with caps, enforce the wall-clock timeout with SIGKILL.
 * `extraFds` adds pipes at fd 3, 4, …: a Buffer is written to the child (then closed); `"read"` is captured.
 */
export function spawnCaptured(
  file: string,
  args: readonly string[],
  opts: {
    cwd: string;
    env: NodeJS.ProcessEnv;
    stdin?: string | undefined;
    timeoutMs: number;
    maxOutputBytes: number;
    extraFds?: (Buffer | "read")[];
  },
): Promise<CapturedRun> {
  const started = performance.now();
  const extra = opts.extraFds ?? [];
  return new Promise<CapturedRun>((resolve, reject) => {
    const child = spawn(file, [...args], {
      cwd: opts.cwd,
      shell: false,
      windowsHide: true,
      env: opts.env,
      stdio: ["pipe", "pipe", "pipe", ...extra.map(() => "pipe" as const)],
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    const extraOut: Buffer[][] = extra.map(() => []);
    let outBytes = 0;
    let errBytes = 0;
    let timedOut = false;
    let outputLimitExceeded = false;

    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child);
    }, opts.timeoutMs);

    const onData = (chunks: Buffer[], isOut: boolean) => (chunk: Buffer) => {
      if (isOut) outBytes += chunk.length;
      else errBytes += chunk.length;
      if ((isOut ? outBytes : errBytes) > opts.maxOutputBytes) {
        outputLimitExceeded = true;
        killTree(child);
        return;
      }
      chunks.push(chunk);
    };
    child.stdout?.on("data", onData(out, true));
    child.stderr?.on("data", onData(err, false));
    extra.forEach((spec, i) => {
      const stream = child.stdio[3 + i] as NodeJS.ReadWriteStream | null;
      if (!stream) return;
      stream.on("error", () => undefined);
      if (spec === "read") stream.on("data", (c: Buffer) => extraOut[i]?.push(c));
      else (stream as NodeJS.WritableStream).end(spec);
    });
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (exitCode, signal) => {
      clearTimeout(timer);
      resolve({
        exitCode,
        signal,
        stdout: Buffer.concat(out).toString("utf8"),
        stderr: Buffer.concat(err).toString("utf8"),
        timedOut,
        outputLimitExceeded,
        durationMs: Math.round(performance.now() - started),
        extraOut: extraOut.map((c) => Buffer.concat(c).toString("utf8")),
      });
    });
    child.stdin?.on("error", () => {
      /* EPIPE when the child exits before reading stdin; the exit status reports the failure. */
    });
    child.stdin?.end(opts.stdin ?? "");
  });
}

/** The `process` provider: a plain child process. No filesystem or network isolation. */
export async function runSandboxed(req: SandboxRequest): Promise<SandboxResult> {
  if (!isAbsolute(req.executable)) {
    throw new Error("sandbox: executable must be an absolute path");
  }
  const workdir = await mkdtemp(join(tmpdir(), "capforge-run-"));
  const prlimit = findPrlimit();
  const limitArgs = prlimit ? prlimitArgs(req.limits) : [];
  const useWrapper = Boolean(prlimit && limitArgs.length > 0);
  const file = useWrapper ? (prlimit as string) : req.executable;
  const args = useWrapper ? [...limitArgs, "--", req.executable, ...req.args] : [...req.args];
  try {
    const r = await spawnCaptured(file, args, {
      cwd: workdir,
      env: processEnv(workdir),
      stdin: req.stdin,
      timeoutMs: req.limits.timeoutMs,
      maxOutputBytes: req.limits.maxOutputBytes,
    });
    const { extraOut: _unused, ...rest } = r;
    return {
      ...rest,
      effectiveArgv: [file, ...args],
      resourceLimitsApplied: useWrapper,
      sandbox: {
        provider: "process",
        isolated: false,
        network: true,
        seccomp: false,
        mounts: [],
        note: "no OS sandbox: the target can read any file and use any network the CAPFORGE user can",
      },
    };
  } finally {
    await rm(workdir, { recursive: true, force: true });
  }
}

/**
 * Process sandbox (baseline). Implements the controls CAPFORGE can enforce without a container runtime:
 *  - spawn without a shell, argv arrays only
 *  - absolute, pre-resolved executable path
 *  - fresh empty working directory per invocation, removed afterwards
 *  - minimal environment (no inherited secrets), HOME pointed at the scratch directory
 *  - wall-clock timeout with SIGKILL, stdout/stderr byte caps
 *  - optional address-space / CPU limits via prlimit(1) on Linux
 * Network egress and filesystem read isolation are NOT enforced here (see THREAT_MODEL.md, ADR-0007);
 * container/namespace isolation is a Planned execution provider.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export interface SandboxLimits {
  timeoutMs: number;
  maxOutputBytes: number;
  maxMemoryBytes?: number | undefined;
  cpuSeconds?: number | undefined;
}

export interface SandboxRequest {
  /** Absolute path to the executable. Never resolved through a shell. */
  executable: string;
  args: readonly string[];
  stdin?: string | undefined;
  limits: SandboxLimits;
}

export interface SandboxResult {
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  outputLimitExceeded: boolean;
  durationMs: number;
  /** argv actually executed, including any prlimit wrapper. */
  effectiveArgv: string[];
  resourceLimitsApplied: boolean;
}

const PRLIMIT_CANDIDATES = ["/usr/bin/prlimit", "/bin/prlimit"];
const SAFE_PATH = "/usr/local/bin:/usr/bin:/bin";

function findPrlimit(): string | undefined {
  if (process.platform !== "linux") return undefined;
  return PRLIMIT_CANDIDATES.find((p) => existsSync(p));
}

export async function runSandboxed(req: SandboxRequest): Promise<SandboxResult> {
  if (!req.executable.startsWith("/")) {
    throw new Error("sandbox: executable must be an absolute path");
  }
  const workdir = await mkdtemp(join(tmpdir(), "capforge-run-"));
  const prlimit = findPrlimit();
  const limitArgs: string[] = [];
  if (prlimit) {
    if (req.limits.maxMemoryBytes) limitArgs.push(`--as=${req.limits.maxMemoryBytes}`);
    if (req.limits.cpuSeconds) limitArgs.push(`--cpu=${req.limits.cpuSeconds}`);
    limitArgs.push("--nofile=64", "--core=0");
  }
  const useWrapper = Boolean(prlimit && limitArgs.length > 0);
  const file = useWrapper ? (prlimit as string) : req.executable;
  const args = useWrapper ? [...limitArgs, "--", req.executable, ...req.args] : [...req.args];

  const started = performance.now();
  try {
    return await new Promise<SandboxResult>((resolve, reject) => {
      const child = spawn(file, args, {
        cwd: workdir,
        shell: false,
        windowsHide: true,
        env: { PATH: SAFE_PATH, HOME: workdir, LANG: "C.UTF-8", LC_ALL: "C.UTF-8", TMPDIR: workdir },
        stdio: ["pipe", "pipe", "pipe"],
      });
      const out: Buffer[] = [];
      const err: Buffer[] = [];
      let outBytes = 0;
      let errBytes = 0;
      let timedOut = false;
      let outputLimitExceeded = false;

      const timer = setTimeout(() => {
        timedOut = true;
        child.kill("SIGKILL");
      }, req.limits.timeoutMs);

      const onData = (chunks: Buffer[], isOut: boolean) => (chunk: Buffer) => {
        if (isOut) outBytes += chunk.length;
        else errBytes += chunk.length;
        if ((isOut ? outBytes : errBytes) > req.limits.maxOutputBytes) {
          outputLimitExceeded = true;
          child.kill("SIGKILL");
          return;
        }
        chunks.push(chunk);
      };
      child.stdout.on("data", onData(out, true));
      child.stderr.on("data", onData(err, false));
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
          effectiveArgv: [file, ...args],
          resourceLimitsApplied: useWrapper,
        });
      });
      child.stdin.on("error", () => {
        /* EPIPE when the child exits before reading stdin; the exit status reports the failure. */
      });
      child.stdin.end(req.stdin ?? "");
    });
  } finally {
    await rm(workdir, { recursive: true, force: true });
  }
}

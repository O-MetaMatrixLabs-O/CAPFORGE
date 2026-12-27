/**
 * Windows execution provider: AppContainer + Job Object (ADR-0015, first slice).
 *
 * Each call gets a fresh, per-run AppContainer profile (Low integrity, no capabilities unless the operation holds the
 * `network` permission class) and a Job Object (at most SANDBOX_MAX_PROCESSES processes, optional memory and CPU-time
 * limits, kill-on-close, UI restrictions). Both are set up by a small C# helper
 * (`./windows/capforge-winsandbox.cs`) that is compiled on first use with the csc.exe of .NET Framework 4.x, which
 * ships with Windows 10/11, and cached under the CAPFORGE state directory by source hash.
 *
 * Filesystem model: an AppContainer can open only objects whose ACL grants its SID (or ALL APPLICATION PACKAGES). The
 * helper grants the run's SID read/execute on the executable and read-only mounts, modify on writable mounts and on a
 * fresh scratch directory, and removes those grants afterwards. What it does NOT hide: everything Windows itself makes
 * readable to ALL APPLICATION PACKAGES (the Windows directory, System32, Program Files, parts of the registry).
 *
 * Fail closed: off Windows, without csc.exe, when the helper cannot be built, or when its status file does not prove
 * that the target was started inside the AppContainer and the job, the call throws SANDBOX_UNAVAILABLE /
 * SANDBOX_FAILED and nothing runs unsandboxed.
 */
import { createHash, randomBytes } from "node:crypto";
import { existsSync, realpathSync } from "node:fs";
import { link, mkdir, mkdtemp, readFile, rename, rm, stat } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join, win32 } from "node:path";
import { fileURLToPath } from "node:url";
import { processEnv, type SandboxReport, type SandboxRequest, type SandboxResult, spawnCaptured } from "../sandbox.ts";
import { CapforgeError } from "../util.ts";
import { SANDBOX_MAX_PROCESSES } from "./bwrap.ts";
import { executableForSandbox } from "./chocolatey-shim.ts";
import { adjacentImportedDlls } from "./pe-imports.ts";
import {
  leaseDir,
  leaseFileName,
  listLeases,
  parseSweepOutput,
  type SandboxLease,
  type SweepReport,
  serializeLease,
  writeFileAtomic,
} from "./windows-leases.ts";

/** Prefix of every per-run AppContainer profile name; the helper refuses any other name. */
export const APPCONTAINER_PROFILE_PREFIX = "CAPFORGE.Run.";

/** Extra wall-clock time the Node side waits beyond the helper's own timeout before it kills the helper. */
const HELPER_GRACE_MS = 15_000;

/** What the AppContainer sandbox does not cover; recorded in every audit record it produces. */
export const APPCONTAINER_NOTE =
  "Windows AppContainer (per-run profile, Low integrity) + Job Object. Still readable inside: files and registry " +
  "keys Windows grants to ALL APPLICATION PACKAGES (Windows, System32, Program Files). No syscall filter.";

export function helperSourcePath(): string {
  return fileURLToPath(new URL("./windows/capforge-winsandbox.cs", import.meta.url));
}

/** csc.exe locations of .NET Framework 4.x, most specific first. */
export function cscCandidates(systemRoot: string): string[] {
  const fx = win32.join(systemRoot, "Microsoft.NET");
  return [
    win32.join(fx, "Framework64", "v4.0.30319", "csc.exe"),
    win32.join(fx, "FrameworkArm64", "v4.0.30319", "csc.exe"),
    win32.join(fx, "Framework", "v4.0.30319", "csc.exe"),
  ];
}

export function findCsc(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  exists: (p: string) => boolean = existsSync,
): string | undefined {
  if (platform !== "win32") return undefined;
  const root = env.SystemRoot ?? env.SYSTEMROOT ?? "C:\\Windows";
  return cscCandidates(root).find((p) => exists(p));
}

/** Where the compiled helper is cached: <CAPFORGE_HOME>/sandbox-helper, else ~/.capforge/sandbox-helper. */
export function helperCacheDir(env: NodeJS.ProcessEnv = process.env, home: string = homedir()): string {
  const configured = env.CAPFORGE_HOME?.trim();
  return configured ? join(configured, "sandbox-helper") : join(home, ".capforge", "sandbox-helper");
}

/**
 * Quote one argument for CreateProcess the way the Microsoft C runtime (and CommandLineToArgvW) parses it back:
 * backslashes are literal except before a double quote, where they are doubled.
 */
export function windowsQuoteArg(arg: string): string {
  if (arg !== "" && !/[ \t\n\v"]/.test(arg)) return arg;
  let out = '"';
  let backslashes = 0;
  for (const ch of arg) {
    if (ch === "\\") {
      backslashes++;
      continue;
    }
    if (ch === '"') {
      out += `${"\\".repeat(backslashes * 2 + 1)}"`;
    } else {
      out += "\\".repeat(backslashes) + ch;
    }
    backslashes = 0;
  }
  return `${out}${"\\".repeat(backslashes * 2)}"`;
}

/** Full command line for CreateProcess: the program name, then the quoted arguments. No shell is involved. */
export function windowsCommandLine(executable: string, args: readonly string[]): string {
  return [executable, ...args].map(windowsQuoteArg).join(" ");
}

export interface AppContainerGrant {
  path: string;
  mode: "ro" | "rw";
}

export interface AppContainerPlan {
  profile: string;
  grants: AppContainerGrant[];
  helperArgs: string[];
  report: SandboxReport;
}

export function newProfileName(): string {
  return `${APPCONTAINER_PROFILE_PREFIX}${randomBytes(8).toString("hex")}`;
}

function withRealPath(path: string, realpath: (p: string) => string): string[] {
  let real = path;
  try {
    real = realpath(path);
  } catch {
    /* the helper reports a missing path as a grant failure */
  }
  return real.toLowerCase() === path.toLowerCase() ? [path] : [path, real];
}

/** Pure: the helper arguments and the audit report for one request. */
export function planAppContainer(
  req: SandboxRequest,
  ctx: { workdir: string; statusFile: string; profile: string; realpath?: (p: string) => string },
): AppContainerPlan {
  if (!win32.isAbsolute(req.executable)) {
    throw new CapforgeError("SANDBOX_FAILED", "sandbox: executable must be an absolute path; nothing was executed");
  }
  if (/\.(cmd|bat)$/i.test(req.executable)) {
    throw new CapforgeError(
      "SANDBOX_FAILED",
      "sandbox: .cmd/.bat files need a shell (cmd.exe) and are not run; nothing was executed",
    );
  }
  const realpath = ctx.realpath ?? realpathSync;
  const grants: AppContainerGrant[] = [];
  const add = (path: string, mode: "ro" | "rw") => {
    for (const p of withRealPath(path, realpath)) {
      if (!grants.some((g) => g.path.toLowerCase() === p.toLowerCase() && g.mode === mode))
        grants.push({ path: p, mode });
    }
  };
  add(req.executable, "ro");
  for (const p of req.extraReadOnly ?? []) add(p, "ro");
  for (const m of req.mounts ?? []) add(m.path, m.writable ? "rw" : "ro");
  grants.push({ path: ctx.workdir, mode: "rw" });

  const helperArgs = [
    "--profile",
    ctx.profile,
    "--status",
    ctx.statusFile,
    "--cwd",
    ctx.workdir,
    "--app",
    req.executable,
    "--cmdline-b64",
    Buffer.from(windowsCommandLine(req.executable, req.args), "utf8").toString("base64"),
    "--timeout-ms",
    String(Math.max(1, Math.round(req.limits.timeoutMs))),
    "--max-processes",
    String(SANDBOX_MAX_PROCESSES),
  ];
  if (req.limits.maxMemoryBytes) helperArgs.push("--memory-bytes", String(Math.round(req.limits.maxMemoryBytes)));
  if (req.limits.cpuSeconds) helperArgs.push("--cpu-seconds", String(Math.ceil(req.limits.cpuSeconds)));
  if (req.network) helperArgs.push("--network");
  for (const g of grants) helperArgs.push(g.mode === "rw" ? "--grant-rw" : "--grant-ro", g.path);

  return {
    profile: ctx.profile,
    grants,
    helperArgs,
    report: {
      provider: "appcontainer",
      isolated: true,
      network: Boolean(req.network),
      seccomp: false,
      mounts: (req.mounts ?? []).map((m) => ({ path: m.path, mode: m.writable ? ("rw" as const) : ("ro" as const) })),
      note: APPCONTAINER_NOTE,
    },
  };
}

export interface HelperStatus {
  started: boolean;
  finished: boolean;
  timedOut: boolean;
  cleanupDone: boolean;
  pid?: number;
  sid?: string;
  error?: { at: string; message: string; win32: number };
  cleanupErrors?: string;
}

/** Parse the helper's status file (one JSON object per line). Malformed lines are ignored, never trusted. */
export function parseHelperStatus(text: string): HelperStatus {
  const s: HelperStatus = { started: false, finished: false, timedOut: false, cleanupDone: false };
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let rec: Record<string, unknown>;
    try {
      rec = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }
    switch (rec.stage) {
      case "profile":
        if (typeof rec.sid === "string") s.sid = rec.sid;
        break;
      case "started":
        s.started = true;
        if (typeof rec.pid === "number") s.pid = rec.pid;
        break;
      case "error":
        s.error = { at: String(rec.at ?? "?"), message: String(rec.message ?? ""), win32: Number(rec.win32 ?? 0) };
        break;
      case "finished":
        s.finished = true;
        s.timedOut = rec.timedOut === true;
        s.cleanupDone = rec.cleanup === "done";
        if (typeof rec.cleanupErrors === "string" && rec.cleanupErrors) s.cleanupErrors = rec.cleanupErrors;
        break;
    }
  }
  return s;
}

let helperPromise: Promise<string> | undefined;

/** Build (once per source version) and return the helper executable. Throws SANDBOX_UNAVAILABLE. */
export function ensureWindowsHelper(): Promise<string> {
  helperPromise ??= buildHelper().catch((e) => {
    helperPromise = undefined;
    throw e;
  });
  return helperPromise;
}

/**
 * Publish a freshly compiled helper at its cache path without ever replacing or truncating a file another process
 * may be executing. A hard link fails with EEXIST if the destination exists (Windows and POSIX alike), so the first
 * complete build wins and every later concurrent build simply uses it. Falls back to rename only where hard links
 * are not supported by the file system.
 */
export async function publishCompiledHelper(built: string, exe: string): Promise<void> {
  try {
    await link(built, exe);
    return;
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === "EEXIST") return; // another process published the same version first; it is identical
    if (code !== "EPERM" && code !== "ENOSYS" && code !== "ENOTSUP" && code !== "EXDEV" && code !== "EACCES") throw e;
  }
  if (await isNonEmptyFile(exe)) return;
  try {
    await rename(built, exe);
  } catch (e) {
    if (!(await isNonEmptyFile(exe))) throw e;
  }
}

async function isNonEmptyFile(path: string): Promise<boolean> {
  try {
    const st = await stat(path);
    return st.isFile() && st.size > 0;
  } catch {
    return false;
  }
}

async function buildHelper(): Promise<string> {
  const csc = findCsc();
  if (!csc) {
    throw new CapforgeError(
      "SANDBOX_UNAVAILABLE",
      "the Windows sandbox needs csc.exe from .NET Framework 4.x (part of Windows 10/11) to build its helper, and it " +
        "was not found under %SystemRoot%\\Microsoft.NET; for development only, disable the sandbox with " +
        "CAPFORGE_SANDBOX=off",
    );
  }
  const source = helperSourcePath();
  const text = await readFile(source, "utf8");
  const hash = createHash("sha256").update(text).update("\0").update(csc).digest("hex").slice(0, 16);
  const dir = helperCacheDir();
  const exe = join(dir, `capforge-winsandbox-${hash}.exe`);
  if (existsSync(exe)) return exe;
  await mkdir(dir, { recursive: true });
  const build = await mkdtemp(join(dir, ".build-"));
  try {
    const out = join(build, "capforge-winsandbox.exe");
    const r = await spawnCaptured(
      csc,
      ["/nologo", "/target:exe", "/platform:anycpu", "/optimize+", `/out:${out}`, source],
      { cwd: build, env: processEnv(build, "win32"), timeoutMs: 120_000, maxOutputBytes: 1024 * 1024 },
    );
    if (r.exitCode !== 0 || !existsSync(out)) {
      throw new CapforgeError(
        "SANDBOX_UNAVAILABLE",
        `could not build the Windows sandbox helper with ${csc}: ${(r.stdout + r.stderr).trim().slice(0, 800)}`,
      );
    }
    await publishCompiledHelper(out, exe);
    return exe;
  } finally {
    await rm(build, { recursive: true, force: true });
  }
}

/** Creation time of a process as a Windows FILETIME string, via the helper; "" when it cannot be read. */
async function processStartTime(helper: string, pid: number, cwd: string): Promise<string> {
  try {
    const r = await spawnCaptured(helper, ["--proc-start", String(pid)], {
      cwd,
      env: processEnv(cwd, "win32"),
      timeoutMs: 15_000,
      maxOutputBytes: 16 * 1024,
    });
    const text = r.stdout.trim();
    return r.exitCode === 0 && /^\d{1,20}$/.test(text) ? text : "";
  } catch {
    return "";
  }
}

let ownStart: Promise<string> | undefined;

/**
 * Remove leftovers of crashed calls (dead leases). Cheap when there is nothing to do: one directory listing, and the
 * helper is started only if a lease file exists. Never throws; problems are reported on stderr.
 */
export async function sweepWindowsSandboxLeases(
  helper?: string,
  dir: string = leaseDir(),
): Promise<SweepReport | undefined> {
  if (process.platform !== "win32") return undefined;
  const listing = await listLeases(dir);
  if (listing.leases.length === 0 && listing.temps.length === 0) {
    return { cleaned: [], live: [], malformed: [], failed: [] };
  }
  try {
    const exe = helper ?? (await ensureWindowsHelper());
    const r = await spawnCaptured(exe, ["--sweep", "--lease-dir", dir], {
      cwd: dir,
      env: processEnv(dir, "win32"),
      timeoutMs: 120_000,
      maxOutputBytes: 1024 * 1024,
    });
    const report = parseSweepOutput(r.stdout);
    if (report.failed.length > 0) {
      process.stderr.write(
        `capforge: WARNING: could not remove leftovers of ${report.failed.length} crashed Windows sandbox run(s): ` +
          `${report.failed.map((f) => `${f.profile}: ${f.error}`).join("; ")}\n`,
      );
    }
    return report;
  } catch (e) {
    process.stderr.write(
      `capforge: WARNING: Windows sandbox leftover sweep failed: ${e instanceof Error ? e.message : e}\n`,
    );
    return undefined;
  }
}

/** Run one request in a per-run AppContainer + Job Object. Throws SANDBOX_UNAVAILABLE / SANDBOX_FAILED instead. */
export async function runInAppContainer(req: SandboxRequest): Promise<SandboxResult> {
  if (process.platform !== "win32") {
    throw new CapforgeError(
      "SANDBOX_UNAVAILABLE",
      `the AppContainer sandbox exists only on Windows (this is ${process.platform}); nothing was executed`,
    );
  }
  const helper = await ensureWindowsHelper();
  const leases = leaseDir();
  // Leftovers of calls whose Node process (and helper) died are undone before this call starts.
  await sweepWindowsSandboxLeases(helper, leases);
  // A Chocolatey shim cannot start its real target inside the AppContainer; run the real target instead. Packages
  // forged since shim resolution was added are already pinned to the real target, so this matters for older packages.
  const launch = executableForSandbox(req.executable);
  // DLLs that sit next to the executable and are imported by it are granted read/execute like the executable itself.
  const adjacent = adjacentImportedDlls(launch.executable);
  req = {
    ...req,
    executable: launch.executable,
    extraReadOnly: [...(req.extraReadOnly ?? []), ...adjacent],
  };
  const workdir = await mkdtemp(join(tmpdir(), "capforge-run-"));
  // The status file lives in a directory the target is never granted, so the target cannot forge it.
  const control = await mkdtemp(join(tmpdir(), "capforge-ctl-"));
  const statusFile = join(control, "status.jsonl");
  const plan = planAppContainer(req, { workdir, statusFile, profile: newProfileName() });
  const leaseFile = join(leases, leaseFileName(plan.profile));
  let leaseWritten = false;
  let tornDown = false;
  try {
    // The lease is durable before the helper creates the profile or changes any ACL.
    try {
      await mkdir(leases, { recursive: true });
      ownStart ??= processStartTime(helper, process.pid, control);
      const lease: SandboxLease = {
        version: 1,
        profileName: plan.profile,
        grantedPaths: plan.grants.map((g) => g.path),
        scratchDir: workdir,
        controlDir: control,
        ownerPid: process.pid,
        ownerStart: await ownStart,
        createdAt: new Date().toISOString(),
      };
      await writeFileAtomic(leaseFile, serializeLease(lease));
      leaseWritten = true;
    } catch (e) {
      throw new CapforgeError(
        "SANDBOX_UNAVAILABLE",
        `cannot write the Windows sandbox lease in ${leases}, nothing was executed: ${e instanceof Error ? e.message : e}`,
      );
    }
    let r: Awaited<ReturnType<typeof spawnCaptured>>;
    try {
      r = await spawnCaptured(helper, [...plan.helperArgs, "--lease-dir", leases], {
        cwd: control,
        env: helperEnv(workdir),
        stdin: req.stdin,
        timeoutMs: req.limits.timeoutMs + HELPER_GRACE_MS,
        maxOutputBytes: req.limits.maxOutputBytes,
      });
    } catch (e) {
      throw new CapforgeError(
        "SANDBOX_UNAVAILABLE",
        `the Windows sandbox helper could not be started, nothing was executed: ${e instanceof Error ? e.message : e}`,
      );
    }
    const status = parseHelperStatus(await readFile(statusFile, "utf8").catch(() => ""));
    let cleaned = status.finished && status.cleanupDone;
    if (!cleaned) cleaned = await cleanupRun(helper, plan, control);
    tornDown = cleaned;
    if (!status.started) {
      const why = status.error
        ? `${status.error.at}: ${status.error.message} (Win32 error ${status.error.win32})`
        : r.stderr.trim().slice(0, 500) || `helper exit ${r.exitCode}`;
      throw new CapforgeError("SANDBOX_FAILED", `the Windows sandbox did not start, nothing was executed: ${why}`);
    }
    const { extraOut: _ignored, ...rest } = r;
    return {
      ...rest,
      timedOut: r.timedOut || status.timedOut,
      effectiveArgv: [helper, ...plan.helperArgs],
      resourceLimitsApplied: true,
      sandbox: plan.report,
    };
  } finally {
    const scratchGone = await rm(workdir, { recursive: true, force: true }).then(
      () => true,
      () => false,
    );
    const controlGone = await rm(control, { recursive: true, force: true }).then(
      () => true,
      () => false,
    );
    // The lease goes last, and only if teardown really finished; otherwise the next sweep retries it.
    if (leaseWritten && tornDown && scratchGone && controlGone) {
      await rm(leaseFile, { force: true }).catch(() => undefined);
    }
  }
}

/**
 * The target inherits this environment from the helper: the minimal Windows one plus LOCALAPPDATA, which CreateProcess
 * needs to set up an AppContainer (without it, it fails with ERROR_ENVVAR_NOT_FOUND, seen in CI). Per Microsoft's
 * documentation Windows then points LOCALAPPDATA/TEMP/TMP of the AppContainer process at the profile's own folder (not
 * checked by a test here); that folder is removed with the per-run profile.
 */
export function helperEnv(
  workdir: string,
  env: NodeJS.ProcessEnv = process.env,
  home: string = homedir(),
): NodeJS.ProcessEnv {
  return { ...processEnv(workdir, "win32"), LOCALAPPDATA: env.LOCALAPPDATA ?? win32.join(home, "AppData", "Local") };
}

/** Backstop when the helper was killed before it could undo its grants (output cap, crash): undo them now. */
async function cleanupRun(helper: string, plan: AppContainerPlan, cwd: string): Promise<boolean> {
  const args = ["--cleanup", "--profile", plan.profile];
  for (const g of plan.grants) args.push("--path", g.path);
  try {
    const r = await spawnCaptured(helper, args, {
      cwd,
      env: processEnv(cwd, "win32"),
      timeoutMs: 30_000,
      maxOutputBytes: 64 * 1024,
    });
    if (r.exitCode !== 0) {
      process.stderr.write(`capforge: WARNING: sandbox cleanup incomplete for ${plan.profile}: ${r.stderr.trim()}\n`);
      return false;
    }
    return true;
  } catch (e) {
    process.stderr.write(
      `capforge: WARNING: sandbox cleanup failed for ${plan.profile}: ${e instanceof Error ? e.message : e}\n`,
    );
    return false;
  }
}

/**
 * Crash-leftover leases for the Windows AppContainer sandbox (ADR-0015).
 *
 * Before a sandboxed call creates its AppContainer profile or changes any ACL, the Node side writes a lease file
 * (<state>/sandbox-leases/<profile>.json, atomically via temp + rename). It records the per-run profile name, every
 * path the helper may grant, the scratch and control directories, and the owning Node process (pid plus its creation
 * time, so a reused pid is not mistaken for the owner). Once the helper starts, it adds its own pid and creation time
 * to the lease, before it creates the profile. The lease is removed only after the call's teardown finished: grants
 * revoked, profile deleted, scratch and control directories removed.
 *
 * A lease whose owners are all dead is a leftover of a crashed call. The helper's --sweep mode undoes it: it derives
 * the AppContainer SID from the profile name, removes that SID's ACEs from the recorded paths (under the same
 * cross-process ACL mutex as normal grants), deletes the profile, removes the scratch and control directories and
 * finally the lease. Leases of live calls are never touched.
 *
 * This module is platform independent so its parsing and bookkeeping can be unit tested on Linux.
 */
import { randomBytes } from "node:crypto";
import { open, readdir, readFile, rename, rm } from "node:fs/promises";
import { basename, dirname, join, win32 } from "node:path";
import { helperCacheDir } from "./appcontainer.ts";

export const LEASE_VERSION = 1;

/** Per-run profile names: the prefix plus 16 lowercase hex digits (newProfileName). */
export const LEASE_PROFILE_PATTERN = /^CAPFORGE\.Run\.[0-9a-f]{16}$/;

export interface SandboxLease {
  version: 1;
  profileName: string;
  /** Every path the helper may add an ACE to: executable, real paths, adjacent DLLs, mounts, scratch directory. */
  grantedPaths: string[];
  scratchDir: string;
  controlDir: string;
  /** The Node process that owns the call. */
  ownerPid: number;
  /** Creation time of the owner (Windows FILETIME, 100 ns units since 1601) as a decimal string; "" if unknown. */
  ownerStart: string;
  createdAt: string;
  /** Added by the helper when it starts. */
  helperPid?: number;
  helperStart?: string;
}

/** Where leases live: next to the helper cache, <CAPFORGE_HOME>/sandbox-leases or ~/.capforge/sandbox-leases. */
export function leaseDir(env: NodeJS.ProcessEnv = process.env, home?: string): string {
  const cache = home === undefined ? helperCacheDir(env) : helperCacheDir(env, home);
  return join(dirname(cache), "sandbox-leases");
}

export function leaseFileName(profileName: string): string {
  return `${profileName}.json`;
}

export function serializeLease(lease: SandboxLease): string {
  return `${JSON.stringify(lease, null, 2)}\n`;
}

const isPid = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0 && v <= 0xffffffff;
const isStart = (v: unknown): v is string => typeof v === "string" && /^\d{0,20}$/.test(v);
const isAbsWin = (v: unknown): v is string =>
  typeof v === "string" && v.length > 2 && v.length < 32768 && /^([A-Za-z]:[\\/]|\\\\)/.test(v) && !v.includes("\0");

/**
 * Parse a lease. Returns undefined for anything malformed; the sweep leaves malformed leases alone and reports them,
 * because it cannot know which profile or paths they refer to.
 */
export function parseLease(text: string): SandboxLease | undefined {
  let rec: unknown;
  try {
    rec = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (typeof rec !== "object" || rec === null || Array.isArray(rec)) return undefined;
  const r = rec as Record<string, unknown>;
  if (r.version !== LEASE_VERSION) return undefined;
  if (typeof r.profileName !== "string" || !LEASE_PROFILE_PATTERN.test(r.profileName)) return undefined;
  if (!Array.isArray(r.grantedPaths) || r.grantedPaths.length > 1024 || !r.grantedPaths.every(isAbsWin))
    return undefined;
  if (!isAbsWin(r.scratchDir) || !isAbsWin(r.controlDir)) return undefined;
  if (!isPid(r.ownerPid) || !isStart(r.ownerStart)) return undefined;
  if (typeof r.createdAt !== "string") return undefined;
  if (r.helperPid !== undefined && !isPid(r.helperPid)) return undefined;
  if (r.helperStart !== undefined && !isStart(r.helperStart)) return undefined;
  const lease: SandboxLease = {
    version: 1,
    profileName: r.profileName,
    grantedPaths: [...(r.grantedPaths as string[])],
    scratchDir: r.scratchDir,
    controlDir: r.controlDir,
    ownerPid: r.ownerPid,
    ownerStart: r.ownerStart,
    createdAt: r.createdAt,
  };
  if (r.helperPid !== undefined) lease.helperPid = r.helperPid as number;
  if (r.helperStart !== undefined) lease.helperStart = r.helperStart as string;
  return lease;
}

/** A scratch or control directory is removed by the sweep only if it has the name mkdtemp gives our directories. */
export function isOwnTempDir(path: string, prefix: "capforge-run-" | "capforge-ctl-"): boolean {
  const name = win32.basename(path.replace(/[\\/]+$/, ""));
  return name.startsWith(prefix) && name.length > prefix.length;
}

/** Write a file atomically: a unique temp file in the same directory, then rename over nothing (new file). */
export async function writeFileAtomic(path: string, contents: string): Promise<void> {
  const tmp = join(dirname(path), `.${basename(path)}.${randomBytes(6).toString("hex")}.tmp`);
  try {
    const handle = await open(tmp, "wx", 0o600);
    try {
      await handle.writeFile(contents);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(tmp, path);
  } catch (e) {
    await rm(tmp, { force: true }).catch(() => undefined);
    throw e;
  }
}

export interface LeaseListing {
  /** Lease files (<profile>.json). */
  leases: string[];
  /** Temp files of interrupted writes. */
  temps: string[];
}

/** List the lease directory. A missing directory is empty (the common case, one failed readdir). */
export async function listLeases(dir: string): Promise<LeaseListing> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return { leases: [], temps: [] };
  }
  return {
    leases: names.filter((n) => n.endsWith(".json") && !n.startsWith(".")).sort(),
    temps: names.filter((n) => n.startsWith(".") && n.endsWith(".tmp")).sort(),
  };
}

/** Read and parse every lease; malformed ones are reported separately. */
export async function readLeases(
  dir: string,
): Promise<{ valid: { file: string; lease: SandboxLease }[]; malformed: string[] }> {
  const { leases } = await listLeases(dir);
  const valid: { file: string; lease: SandboxLease }[] = [];
  const malformed: string[] = [];
  for (const name of leases) {
    const file = join(dir, name);
    const lease = parseLease(await readFile(file, "utf8").catch(() => ""));
    // The file name must agree with the profile it records, otherwise it was not written by us.
    if (lease && leaseFileName(lease.profileName) === name) valid.push({ file, lease });
    else malformed.push(name);
  }
  return { valid, malformed };
}

export interface SweepReport {
  /** Dead leases whose leftovers were removed. */
  cleaned: string[];
  /** Leases whose owner (Node or helper) is still running; untouched. */
  live: string[];
  /** Lease files that could not be parsed; untouched. */
  malformed: string[];
  /** Dead leases whose cleanup failed; kept so a later sweep retries. */
  failed: { profile: string; error: string }[];
}

/** Parse the helper's --sweep output (one JSON object per line). */
export function parseSweepOutput(text: string): SweepReport {
  const report: SweepReport = { cleaned: [], live: [], malformed: [], failed: [] };
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let rec: Record<string, unknown>;
    try {
      rec = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }
    const profile = typeof rec.profile === "string" ? rec.profile : "?";
    switch (rec.lease) {
      case "cleaned":
        report.cleaned.push(profile);
        break;
      case "live":
        report.live.push(profile);
        break;
      case "malformed":
        report.malformed.push(profile);
        break;
      case "failed":
        report.failed.push({ profile, error: typeof rec.detail === "string" ? rec.detail : "" });
        break;
    }
  }
  return report;
}

/**
 * Decide from recorded and observed process identity whether a recorded process is still the same live process.
 * `observed` is undefined when the pid does not exist, and null when it exists but its creation time is unknown.
 * Pure, for unit tests; the helper applies the same rule.
 */
export function sameProcessAlive(recordedStart: string, observed: { start: string } | null | undefined): boolean {
  if (observed === undefined) return false;
  if (recordedStart === "" || observed === null || observed.start === "") return true; // cannot disprove: assume alive
  return recordedStart === observed.start;
}

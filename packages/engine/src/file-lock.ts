/**
 * Advisory cross-process lock for CAPFORGE state files (audit log, registry index, package builds).
 *
 * The lock is a file created with `O_EXCL` (`wx`) next to the protected path and holds the owner's pid.
 * It coordinates cooperating CAPFORGE processes on one machine; it is not a security boundary. A lock whose
 * owner pid no longer exists, or that is older than `staleMs`, is taken over. Takeover renames the stale lock
 * aside after re-checking that it is still the lock we judged stale, which narrows (but cannot fully close)
 * the classic takeover race; the staleness window is deliberately long compared to the critical sections.
 */
import { randomUUID } from "node:crypto";
import { open, readFile, rename, rm, stat } from "node:fs/promises";
import { CapforgeError } from "./util.ts";

export interface FileLockOptions {
  /** Give up after this long and throw `LOCK_TIMEOUT`. Default 15 s. */
  timeoutMs?: number;
  /** Treat a lock older than this as abandoned even if its owner pid looks alive. Default 30 s. */
  staleMs?: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function pidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM"; // exists but owned by someone else
  }
}

async function isStale(lockPath: string, staleMs: number): Promise<string | null> {
  let content: string;
  let mtimeMs: number;
  try {
    content = await readFile(lockPath, "utf8");
    mtimeMs = (await stat(lockPath)).mtimeMs;
  } catch {
    return null; // vanished: not stale, simply retry acquisition
  }
  const pid = Number.parseInt(content.trim(), 10);
  // A just-created lock can be empty for an instant before the pid is written: only age counts then.
  const ownerDead = content.trim() !== "" && !pidAlive(pid);
  const tooOld = Date.now() - mtimeMs > staleMs;
  return ownerDead || tooOld ? content : null;
}

/** Run `fn` while holding the lock at `<path>.lock`. Re-entrant use from the same call chain is not supported. */
export async function withFileLock<T>(path: string, fn: () => Promise<T>, opts: FileLockOptions = {}): Promise<T> {
  const lockPath = `${path}.lock`;
  const timeoutMs = opts.timeoutMs ?? 15_000;
  const staleMs = opts.staleMs ?? 30_000;
  const deadline = Date.now() + timeoutMs;
  let delay = 2;
  for (;;) {
    try {
      const handle = await open(lockPath, "wx", 0o600);
      try {
        await handle.writeFile(`${process.pid}\n`);
      } finally {
        await handle.close();
      }
      break;
    } catch (e) {
      // EEXIST: another holder has the lock. On Windows, creating the lock while another process is deleting it (it is
      // "delete pending") fails with EPERM/EACCES instead of EEXIST; treat that as busy and retry, bounded by the timeout.
      const code = (e as NodeJS.ErrnoException).code;
      const busy = code === "EEXIST" || (process.platform === "win32" && (code === "EPERM" || code === "EACCES"));
      if (!busy) throw e;
    }
    const staleContent = await isStale(lockPath, staleMs);
    if (staleContent !== null) {
      // Take over only if the lock on disk is still the one we judged stale.
      const again = await readFile(lockPath, "utf8").catch(() => null);
      if (again === staleContent) {
        const aside = `${lockPath}.stale-${randomUUID()}`;
        if (
          await rename(lockPath, aside).then(
            () => true,
            () => false,
          )
        )
          await rm(aside, { force: true });
      }
      continue;
    }
    if (Date.now() > deadline) {
      throw new CapforgeError("LOCK_TIMEOUT", `could not acquire lock ${lockPath} within ${timeoutMs} ms`);
    }
    await sleep(delay);
    delay = Math.min(delay * 2, 50);
  }
  try {
    return await fn();
  } finally {
    await rm(lockPath, { force: true });
  }
}

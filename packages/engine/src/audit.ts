/**
 * Append-only JSONL audit log with a SHA-256 hash chain (tamper-evident, not tamper-proof:
 * anyone with write access can rewrite the whole chain; external anchoring/signing is Planned).
 * Safe for several processes sharing one file: appends take a file lock and re-read the tail record.
 * Records store digests of inputs/outputs, never raw payloads, to limit secret exposure.
 */
import { appendFile, mkdir, open, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { AuditRecord } from "@capforge/capability-spec";
import { withFileLock } from "./file-lock.ts";
import { CapforgeError, canonicalJson, newId, nowIso, sha256 } from "./util.ts";

export type AuditEntry = Omit<AuditRecord, "seq" | "id" | "timestamp" | "prevHash" | "hash">;

export interface AuditSink {
  append(entry: AuditEntry): Promise<AuditRecord>;
}

/** Bytes read from the end of the file when looking for the last record; doubled until a full line is found. */
const TAIL_WINDOW = 64 * 1024;

/**
 * Last record of a JSONL audit file, or null when the file is missing or empty. Throws `AUDIT_CORRUPT` if the last
 * non-empty line is not a valid record: extending a chain whose tail cannot be read would silently fork it.
 */
export async function readLastAuditRecord(path: string): Promise<AuditRecord | null> {
  let handle: Awaited<ReturnType<typeof open>>;
  try {
    handle = await open(path, "r");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
  try {
    const { size } = await handle.stat();
    let window = TAIL_WINDOW;
    for (;;) {
      const start = Math.max(0, size - window);
      const buf = Buffer.alloc(size - start);
      await handle.read(buf, 0, buf.length, start);
      const text = buf.toString("utf8").replace(/\s+$/, "");
      if (text === "") return null;
      const nl = text.lastIndexOf("\n");
      if (nl === -1 && start > 0) {
        window *= 2; // the last line is longer than the window: read more
        continue;
      }
      const line = text.slice(nl + 1);
      try {
        return AuditRecord.parse(JSON.parse(line));
      } catch (e) {
        throw new CapforgeError(
          "AUDIT_CORRUPT",
          `audit log ${path} is corrupt: its last line is not a valid record (${e instanceof Error ? e.message.split("\n")[0] : String(e)}); refusing to extend it`,
        );
      }
    }
  } finally {
    await handle.close();
  }
}

export class JsonlAuditLog implements AuditSink {
  readonly path: string;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(path: string) {
    this.path = path;
  }

  /**
   * Appends are serialized in this process (queue) and across processes (file lock). The previous hash and
   * sequence number are re-read from the end of the file under the lock on every append, so any number of
   * processes can share one log and the chain stays valid.
   */
  append(entry: AuditEntry): Promise<AuditRecord> {
    const next = this.queue.then(async () => {
      await mkdir(dirname(this.path), { recursive: true });
      return withFileLock(this.path, async () => {
        const last = await readLastAuditRecord(this.path);
        const base = {
          ...entry,
          seq: last ? last.seq + 1 : 0,
          id: newId("audit"),
          timestamp: nowIso(),
          prevHash: last?.hash ?? null,
        };
        const hash = sha256(canonicalJson(base));
        const record = AuditRecord.parse({ ...base, hash });
        await appendFile(this.path, `${JSON.stringify(record)}\n`, { mode: 0o600 });
        return record;
      });
    });
    this.queue = next.catch(() => undefined);
    return next;
  }
}

/** In-memory sink for tests and ephemeral use. */
export class MemoryAuditLog implements AuditSink {
  readonly records: AuditRecord[] = [];
  async append(entry: AuditEntry): Promise<AuditRecord> {
    const prevHash = this.records.at(-1)?.hash ?? null;
    const base = { ...entry, seq: this.records.length, id: newId("audit"), timestamp: nowIso(), prevHash };
    const record = AuditRecord.parse({ ...base, hash: sha256(canonicalJson(base)) });
    this.records.push(record);
    return record;
  }
}

export async function readAuditLog(path: string): Promise<AuditRecord[]> {
  const text = await readFile(path, "utf8");
  return text
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => AuditRecord.parse(JSON.parse(l)));
}

export function verifyAuditChain(records: readonly AuditRecord[]): { valid: boolean; brokenAt?: number } {
  let prev: string | null = null;
  for (const [i, r] of records.entries()) {
    const { hash, ...base } = r;
    if (r.prevHash !== prev || sha256(canonicalJson(base)) !== hash || r.seq !== i)
      return { valid: false, brokenAt: i };
    prev = hash;
  }
  return { valid: true };
}

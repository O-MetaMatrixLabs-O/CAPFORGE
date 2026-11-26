/**
 * Append-only JSONL audit log with a SHA-256 hash chain (tamper-evident, not tamper-proof:
 * anyone with write access can rewrite the whole chain; external anchoring/signing is Planned).
 * Records store digests of inputs/outputs, never raw payloads, to limit secret exposure.
 */
import { appendFile, mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { AuditRecord } from "@capforge/capability-spec";
import { canonicalJson, newId, nowIso, sha256 } from "./util.ts";

export type AuditEntry = Omit<AuditRecord, "seq" | "id" | "timestamp" | "prevHash" | "hash">;

export interface AuditSink {
  append(entry: AuditEntry): Promise<AuditRecord>;
}

export class JsonlAuditLog implements AuditSink {
  readonly path: string;
  private lastHash: string | null | undefined;
  private seq = 0;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(path: string) {
    this.path = path;
  }

  private async init(): Promise<void> {
    if (this.lastHash !== undefined) return;
    await mkdir(dirname(this.path), { recursive: true });
    const records = await readAuditLog(this.path).catch(() => [] as AuditRecord[]);
    const last = records.at(-1);
    this.lastHash = last?.hash ?? null;
    this.seq = last ? last.seq + 1 : 0;
  }

  append(entry: AuditEntry): Promise<AuditRecord> {
    const next = this.queue.then(async () => {
      await this.init();
      const base = {
        ...entry,
        seq: this.seq,
        id: newId("audit"),
        timestamp: nowIso(),
        prevHash: this.lastHash ?? null,
      };
      const hash = sha256(canonicalJson(base));
      const record = AuditRecord.parse({ ...base, hash });
      await appendFile(this.path, `${JSON.stringify(record)}\n`, { mode: 0o600 });
      this.lastHash = hash;
      this.seq += 1;
      return record;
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

/**
 * Read-only view over the audit logs in a state directory for the dashboard. Each log (`rest.jsonl` written by this
 * server, `mcp.jsonl` written by `capforge serve` / `capforge-mcp`) is its own hash chain, so each is verified on its own.
 * A log that cannot be read is reported as such; it is never silently treated as empty.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { AuditRecord } from "@capforge/capability-spec";
import { readAuditLog, verifyAuditChain } from "@capforge/engine";

export const AUDIT_SOURCES = ["rest", "mcp"] as const;
export type AuditSourceName = (typeof AUDIT_SOURCES)[number];

export interface AuditSourceView {
  name: AuditSourceName;
  path: string;
  exists: boolean;
  total: number;
  chain: { valid: boolean; brokenAt?: number };
  /** Set when the file exists but cannot be parsed. */
  error?: string;
}

export interface AuditViewRecord extends AuditRecord {
  source: AuditSourceName;
}

export interface AuditView {
  total: number;
  /** Valid only if every existing log verifies and none is unreadable. */
  chain: { valid: boolean; brokenAt?: number; source?: AuditSourceName };
  sources: AuditSourceView[];
  records: AuditViewRecord[];
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A log being appended to by another process can be caught mid-write: retry once before calling it corrupt. */
async function readWithRetry(path: string): Promise<AuditRecord[]> {
  try {
    return await readAuditLog(path);
  } catch {
    await sleep(60);
    return readAuditLog(path);
  }
}

export async function buildAuditView(auditDir: string, limit: number): Promise<AuditView> {
  const sources: AuditSourceView[] = [];
  const all: AuditViewRecord[] = [];
  for (const name of AUDIT_SOURCES) {
    const path = join(auditDir, `${name}.jsonl`);
    if (!existsSync(path)) {
      sources.push({ name, path, exists: false, total: 0, chain: { valid: true } });
      continue;
    }
    try {
      const records = await readWithRetry(path);
      sources.push({ name, path, exists: true, total: records.length, chain: verifyAuditChain(records) });
      for (const r of records.slice(-limit)) all.push({ ...r, source: name });
    } catch (e) {
      sources.push({
        name,
        path,
        exists: true,
        total: 0,
        chain: { valid: false },
        error: e instanceof Error ? e.message.split("\n")[0] : String(e),
      });
    }
  }
  all.sort((a, b) => (a.timestamp === b.timestamp ? b.seq - a.seq : b.timestamp.localeCompare(a.timestamp)));
  const broken = sources.find((s) => !s.chain.valid);
  return {
    total: sources.reduce((n, s) => n + s.total, 0),
    chain: broken
      ? {
          valid: false,
          ...(broken.chain.brokenAt !== undefined ? { brokenAt: broken.chain.brokenAt } : {}),
          source: broken.name,
        }
      : { valid: true },
    sources,
    records: all.slice(0, limit),
  };
}

import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { JsonlAuditLog, readAuditLog, verifyAuditChain } from "./audit.ts";

const WRITER = resolve(import.meta.dirname, "../../../tests/helpers/audit-writer.ts");

function runWriter(path: string, who: string, count: number): Promise<void> {
  return new Promise((res, rej) => {
    const child = spawn(process.execPath, [WRITER, path, who, String(count)], { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    child.stderr.on("data", (d) => {
      err += d;
    });
    child.on("close", (code) => (code === 0 ? res() : rej(new Error(`writer ${who} exited ${code}: ${err}`))));
  });
}

const entry = {
  principal: "t",
  channel: "internal" as const,
  operationId: "x.read",
  permissions: ["read" as const],
  decision: "allowed" as const,
  approved: false,
  inputSha256: "a".repeat(64),
  target: { name: "x" },
};

describe("audit log across processes", () => {
  it("keeps one valid hash chain when several processes append to the same file concurrently", async () => {
    const dir = await mkdtemp(join(tmpdir(), "capforge-audit-mp-"));
    const path = join(dir, "audit.jsonl");
    const writers = 5;
    const each = 20;
    await Promise.all(Array.from({ length: writers }, (_, i) => runWriter(path, `p${i}`, each)));
    const records = await readAuditLog(path);
    expect(records).toHaveLength(writers * each);
    expect(verifyAuditChain(records)).toEqual({ valid: true });
    expect(new Set(records.map((r) => r.seq)).size).toBe(writers * each);
    for (let i = 0; i < writers; i++) expect(records.filter((r) => r.principal === `p${i}`)).toHaveLength(each);
  }, 60_000);

  it("keeps the chain valid with two instances in one process appending interleaved", async () => {
    const path = join(await mkdtemp(join(tmpdir(), "capforge-audit-two-")), "audit.jsonl");
    const a = new JsonlAuditLog(path);
    const b = new JsonlAuditLog(path);
    await Promise.all(Array.from({ length: 30 }, (_, i) => (i % 2 ? a : b).append(entry)));
    const records = await readAuditLog(path);
    expect(records).toHaveLength(30);
    expect(verifyAuditChain(records)).toEqual({ valid: true });
  });

  it("recovers from a lock left behind by a process that no longer exists", async () => {
    const path = join(await mkdtemp(join(tmpdir(), "capforge-audit-stale-")), "audit.jsonl");
    // PID 2^31-2 is far above any real pid on Linux/macOS, so the lock owner is provably dead.
    await writeFile(`${path}.lock`, `${2 ** 31 - 2}\n`, { flag: "wx" });
    await new JsonlAuditLog(path).append(entry);
    expect(verifyAuditChain(await readAuditLog(path))).toEqual({ valid: true });
  });

  it("refuses to extend a log whose last line is corrupt instead of silently starting a new chain", async () => {
    const dir = await mkdtemp(join(tmpdir(), "capforge-audit-corrupt-"));
    const path = join(dir, "audit.jsonl");
    await new JsonlAuditLog(path).append(entry);
    const text = await readFile(path, "utf8");
    await writeFile(path, `${text}{"seq":1,"trunc`);
    await expect(new JsonlAuditLog(path).append(entry)).rejects.toThrow(/corrupt/i);
    // the existing records were not touched
    expect((await readFile(path, "utf8")).startsWith(text)).toBe(true);
  });

  it("finds the last record even when it is larger than the tail read window", async () => {
    const path = join(await mkdtemp(join(tmpdir(), "capforge-audit-big-")), "audit.jsonl");
    const log = new JsonlAuditLog(path);
    await log.append({ ...entry, reason: "x".repeat(200_000) });
    await new JsonlAuditLog(path).append(entry);
    const records = await readAuditLog(path);
    expect(records.map((r) => r.seq)).toEqual([0, 1]);
    expect(verifyAuditChain(records)).toEqual({ valid: true });
  });

  it("creates the parent directory on first append", async () => {
    const dir = await mkdtemp(join(tmpdir(), "capforge-audit-mk-"));
    await mkdir(join(dir, "a"), { recursive: true });
    const path = join(dir, "a", "b", "audit.jsonl");
    await new JsonlAuditLog(path).append(entry);
    expect(await readAuditLog(path)).toHaveLength(1);
  });
});

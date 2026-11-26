import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { JsonlAuditLog, readAuditLog, verifyAuditChain } from "./audit.ts";
import { Policy } from "./policy.ts";

const read = { id: "x.read", permissions: ["read" as const], requiresApproval: false };
const write = { id: "x.write", permissions: ["write" as const], requiresApproval: true };
const destroy = { id: "x.destroy", permissions: ["destructive" as const], requiresApproval: false };

describe("policy", () => {
  it("denies by default when not granted", () => {
    const p = new Policy({ grants: ["x.other"], allowedPermissions: ["read"] });
    expect(p.decide(read, {})).toMatchObject({ allowed: false, code: "NOT_GRANTED" });
  });

  it("denies permission classes that are not allowed", () => {
    const p = new Policy({ grants: "*", allowedPermissions: ["read"] });
    expect(p.decide(write, { approved: true })).toMatchObject({ allowed: false, code: "PERMISSION_CLASS_DENIED" });
    expect(p.isVisible(write)).toBe(false);
  });

  it("requires explicit approval for write and destructive classes even when the profile forgets", () => {
    const p = new Policy({ grants: "*", allowedPermissions: ["read", "write", "destructive"] });
    expect(p.decide(write, {})).toMatchObject({ allowed: false, code: "APPROVAL_REQUIRED" });
    expect(p.decide(destroy, {})).toMatchObject({ allowed: false, code: "APPROVAL_REQUIRED" });
    expect(p.decide(destroy, { approved: true }).allowed).toBe(true);
    expect(p.decide(read, {}).allowed).toBe(true);
  });

  it("honours operator pre-approval for specific operations only", () => {
    const p = new Policy({
      grants: "*",
      allowedPermissions: ["read", "write", "destructive"],
      preApproved: ["x.write"],
    });
    expect(p.decide(write, {}).allowed).toBe(true);
    expect(p.decide(destroy, {}).allowed).toBe(false);
  });
});

describe("audit log", () => {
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

  it("writes a verifiable hash chain and detects tampering", async () => {
    const path = join(await mkdtemp(join(tmpdir(), "capforge-audit-")), "audit.jsonl");
    const log = new JsonlAuditLog(path);
    await Promise.all([
      log.append(entry),
      log.append(entry),
      log.append({ ...entry, decision: "denied", reason: "nope" }),
    ]);
    const records = await readAuditLog(path);
    expect(records.map((r) => r.seq)).toEqual([0, 1, 2]);
    expect(verifyAuditChain(records)).toEqual({ valid: true });

    // continuing in a new process (new instance) extends the same chain
    await new JsonlAuditLog(path).append(entry);
    expect(verifyAuditChain(await readAuditLog(path))).toEqual({ valid: true });

    const text = await readFile(path, "utf8");
    await writeFile(path, text.replace('"decision":"denied"', '"decision":"allowed"'));
    expect(verifyAuditChain(await readAuditLog(path))).toEqual({ valid: false, brokenAt: 2 });
  });
});

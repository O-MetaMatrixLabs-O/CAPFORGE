import { mkdtemp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { forgedJqPackage } from "../../../tests/helpers/jq.ts";
import { MemoryAuditLog, verifyAuditChain } from "./audit.ts";
import { Harness } from "./harness.ts";
import { Policy } from "./policy.ts";

async function setup(policy = new Policy({ grants: "*", allowedPermissions: ["read", "write"] })) {
  const { map } = await forgedJqPackage();
  const audit = new MemoryAuditLog();
  const artifactDir = await mkdtemp(join(tmpdir(), "capforge-art-"));
  return { harness: new Harness({ map, policy, audit, artifactDir }), audit, artifactDir, map };
}
const ctx = { principal: "test", channel: "internal" as const };

describe("harness against real jq", () => {
  it("evaluates a filter with typed input and output", async () => {
    const { harness } = await setup();
    const r = await harness.invoke("jq.eval", { filter: ".a + .b", input: { a: 2, b: 3 } }, ctx);
    expect(r).toMatchObject({ ok: true, output: { results: [5] } });
  });

  it("treats shell metacharacters in the filter as jq source, never as shell", async () => {
    const { harness } = await setup();
    const r = await harness.invoke("jq.eval", { filter: '"$(id); `whoami`"', nullInput: true }, ctx);
    expect(r).toMatchObject({ ok: true, output: { results: ["$(id); `whoami`"] } });
  });

  it("rejects inputs that violate the operation schema before executing", async () => {
    const { harness, audit } = await setup();
    const r = await harness.invoke("jq.eval", { filter: 42 }, ctx);
    expect(r).toMatchObject({ ok: false, error: { code: "INVALID_INPUT" } });
    expect(audit.records.at(-1)?.argv).toBeUndefined(); // never reached execution
  });

  it("rejects --arg names that are not identifiers", async () => {
    const { harness } = await setup();
    const r = await harness.invoke(
      "jq.eval",
      { filter: ".", nullInput: true, args: { "--from-file": "/etc/passwd" } },
      ctx,
    );
    expect(r).toMatchObject({ ok: false, error: { code: "INVALID_INPUT" } });
  });

  it("enforces the operation timeout on runaway filters", async () => {
    const { harness } = await setup();
    const r = await harness.invoke("jq.eval", { filter: "def f: f; f", nullInput: true }, ctx);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(["TIMEOUT", "PROCESS_FAILED"]).toContain(r.error.code);
  });

  it("gates write operations behind explicit approval and never overwrites", async () => {
    const { harness, artifactDir } = await setup();
    const input = { filter: ".", input: { ok: true }, artifactName: "out.json" };
    expect(await harness.invoke("jq.eval_to_artifact", input, ctx)).toMatchObject({
      ok: false,
      error: { code: "APPROVAL_REQUIRED" },
    });
    expect(await readdir(artifactDir)).toEqual([]);
    expect(await harness.invoke("jq.eval_to_artifact", input, { ...ctx, approved: true })).toMatchObject({ ok: true });
    expect(await readdir(artifactDir)).toEqual(["out.json"]);
    expect(await harness.invoke("jq.eval_to_artifact", input, { ...ctx, approved: true })).toMatchObject({
      ok: false,
      error: { code: "ARTIFACT_EXISTS" },
    });
  });

  it("filters invisible operations and denies ungranted calls", async () => {
    const { harness } = await setup(new Policy({ grants: ["jq.eval"], allowedPermissions: ["read"] }));
    expect(harness.visibleOperations().map((o) => o.id)).toEqual(["jq.eval"]);
    expect(await harness.invoke("jq.version", {}, ctx)).toMatchObject({ ok: false, error: { code: "NOT_GRANTED" } });
  });

  it("refuses to run when the pinned executable hash does not match", async () => {
    const { map } = await forgedJqPackage();
    const tampered = { ...map, target: { ...map.target, executableSha256: "0".repeat(64) } };
    const h = new Harness({
      map: tampered,
      policy: new Policy({ grants: "*", allowedPermissions: ["read"] }),
      audit: new MemoryAuditLog(),
    });
    expect(await h.invoke("jq.version", {}, ctx)).toMatchObject({ ok: false, error: { code: "TARGET_INTEGRITY" } });
  });

  it("audits every decision with digests, redacted argv and a valid chain", async () => {
    const { harness, audit } = await setup();
    await harness.invoke("jq.eval", { filter: "$token", nullInput: true, args: { token: "super-secret-value" } }, ctx);
    await harness.invoke("jq.eval_to_artifact", { filter: ".", artifactName: "a.json" }, ctx);
    await harness.invoke("nope.op", {}, ctx);
    expect(audit.records.map((r) => r.decision)).toEqual(["allowed", "denied", "denied"]);
    expect(JSON.stringify(audit.records)).not.toContain("super-secret-value");
    expect(audit.records[0]?.argv?.some((a) => a.startsWith("<input:args.token sha256:"))).toBe(true);
    expect(verifyAuditChain(audit.records)).toEqual({ valid: true });
  });
});

describe("jq.eval input is required unless nullInput (audit leftover)", () => {
  it("fails with INPUT_REQUIRED instead of silently returning an empty result", async () => {
    const { map } = await forgedJqPackage();
    const harness = new Harness({
      map,
      policy: new Policy({ grants: "*", allowedPermissions: ["read"] }),
      audit: new MemoryAuditLog(),
    });
    const ctx = { principal: "test", channel: "internal" as const };
    const missing = await harness.invoke("jq.eval", { filter: "1 + 1" }, ctx);
    expect(missing).toMatchObject({ ok: false, error: { code: "INPUT_REQUIRED" } });
    expect(JSON.stringify(missing)).toContain("nullInput");
    const explicitFalse = await harness.invoke("jq.eval", { filter: "1 + 1", nullInput: false }, ctx);
    expect(explicitFalse).toMatchObject({ ok: false, error: { code: "INPUT_REQUIRED" } });
    const nullInput = await harness.invoke("jq.eval", { filter: "1 + 1", nullInput: true }, ctx);
    expect(nullInput).toMatchObject({ ok: true, output: { results: [2] } });
    const withInput = await harness.invoke("jq.eval", { filter: ".", input: 5 }, ctx);
    expect(withInput).toMatchObject({ ok: true, output: { results: [5] } });
    const nullValue = await harness.invoke("jq.eval", { filter: ".", input: null }, ctx);
    expect(nullValue).toMatchObject({ ok: true, output: { results: [null] } });
  });
});

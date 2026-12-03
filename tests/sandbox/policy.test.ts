/**
 * Sandbox policy and fail-closed behaviour: which mounts/network each permission class gets, that a missing or
 * broken bubblewrap refuses execution (nothing runs), that the dev opt-out is recorded in the audit, and unit
 * checks of the bwrap argv, the seccomp syscall tables and the ELF reader.
 */
import { existsSync, readFileSync } from "node:fs";
import { copyFile, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  bwrapExecutionProvider,
  DENIED_SYSCALLS,
  findBwrap,
  GENERIC,
  Harness,
  MemoryAuditLog,
  Policy,
  planBwrap,
  readElf,
  resolveElfClosure,
  sandboxModeFromEnv,
  unsandboxedExecutionProvider,
  X86_64,
} from "@capforge/engine";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { forgedJqPackage } from "../helpers/jq.ts";
import { forgedSqlite3Package } from "../helpers/sqlite3.ts";

const ctx = { principal: "sandbox-test", channel: "internal" as const };
const linux = process.platform === "linux";
const savedBwrap = process.env.CAPFORGE_BWRAP;
// Forge before any test points CAPFORGE_BWRAP at a broken path (forging itself runs jq in the sandbox).
beforeAll(async () => {
  await forgedJqPackage();
});
afterEach(() => {
  if (savedBwrap === undefined) delete process.env.CAPFORGE_BWRAP;
  else process.env.CAPFORGE_BWRAP = savedBwrap;
});

async function jqHarness(provider = bwrapExecutionProvider) {
  const { map } = await forgedJqPackage();
  const audit = new MemoryAuditLog();
  const harness = new Harness({
    map,
    policy: new Policy({ grants: "*", allowedPermissions: ["read"] }),
    audit,
    executionProvider: provider,
  });
  return { harness, audit };
}

describe("fail closed", () => {
  it("refuses with SANDBOX_UNAVAILABLE when bubblewrap is missing; nothing runs and the audit says so", async () => {
    process.env.CAPFORGE_BWRAP = "/nonexistent/bwrap";
    const { harness, audit } = await jqHarness();
    const r = await harness.invoke("jq.eval", { filter: ".", input: "1" }, ctx);
    expect(r).toMatchObject({ ok: false, error: { code: "SANDBOX_UNAVAILABLE" } });
    const rec = audit.records.at(-1);
    expect(rec?.outcome).toMatchObject({ ok: false });
    expect(rec?.sandbox).toMatchObject({ provider: "bwrap", isolated: false, note: "refused: nothing was executed" });
  });

  it.skipIf(!linux || !existsSync("/bin/false"))(
    "refuses with SANDBOX_FAILED when the sandbox does not come up (bwrap replaced by /bin/false)",
    async () => {
      process.env.CAPFORGE_BWRAP = "/bin/false";
      const { harness } = await jqHarness();
      const r = await harness.invoke("jq.eval", { filter: ".", input: "1" }, ctx);
      expect(r).toMatchObject({ ok: false, error: { code: "SANDBOX_FAILED" } });
    },
  );

  it("an explicit CAPFORGE_BWRAP that does not exist never falls back to another bwrap", () => {
    process.env.CAPFORGE_BWRAP = "/nonexistent/bwrap";
    expect(findBwrap()).toBeUndefined();
    process.env.CAPFORGE_BWRAP = "relative/bwrap";
    expect(findBwrap()).toBeUndefined();
  });

  it("the sandbox is required unless explicitly switched off", () => {
    expect(sandboxModeFromEnv({})).toBe("required");
    expect(sandboxModeFromEnv({ CAPFORGE_SANDBOX: "required" })).toBe("required");
    expect(sandboxModeFromEnv({ CAPFORGE_SANDBOX: "garbage" })).toBe("required");
    for (const v of ["off", "0", "false", "no", "disabled", "OFF"]) {
      expect(sandboxModeFromEnv({ CAPFORGE_SANDBOX: v }), v).toBe("off");
    }
  });

  it("the dev opt-out is recorded in the audit as unisolated", async () => {
    const { harness, audit } = await jqHarness(unsandboxedExecutionProvider);
    const r = await harness.invoke("jq.eval", { filter: ".", input: "1" }, ctx);
    expect(r.ok).toBe(true);
    expect(audit.records.at(-1)?.sandbox).toMatchObject({ provider: "process", isolated: false });
  });
});

describe.skipIf(!linux || (!findBwrap() && process.env.CAPFORGE_REQUIRE_SANDBOX_TESTS !== "1"))(
  "per-call policy from permission class",
  () => {
    it("jq.eval (read, no workspace guard) runs isolated with no mounts and no network", async () => {
      const { harness, audit } = await jqHarness();
      const r = await harness.invoke("jq.eval", { filter: ".a", input: { a: 1 } }, ctx);
      expect(r.ok, JSON.stringify(r)).toBe(true);
      expect(audit.records.at(-1)?.sandbox).toMatchObject({
        provider: "bwrap",
        isolated: true,
        network: false,
        mounts: [],
      });
    });

    it("sqlite3.query mounts the workspace read-only; an approved sqlite3.execute mounts it read-write", async () => {
      const { map, workspaceDir: seeded } = await forgedSqlite3Package();
      const workspaceDir = await mkdtemp(join(tmpdir(), "capforge-sbx-ws-"));
      await copyFile(join(seeded, "demo.db"), join(workspaceDir, "demo.db"));
      const audit = new MemoryAuditLog();
      const harness = new Harness({
        map,
        policy: new Policy({ grants: "*", allowedPermissions: ["read", "write"] }),
        audit,
        workspaceDir,
        executionProvider: bwrapExecutionProvider,
      });
      const q = await harness.invoke("sqlite3.query", { database: "demo.db", sql: "SELECT 1 AS one" }, ctx);
      expect(q.ok, JSON.stringify(q)).toBe(true);
      expect(audit.records.at(-1)?.sandbox).toMatchObject({
        isolated: true,
        mounts: [{ path: workspaceDir, mode: "ro" }],
      });

      const unapproved = await harness.invoke(
        "sqlite3.execute",
        { database: "demo.db", sql: "CREATE TEMP TABLE t(x)" },
        ctx,
      );
      expect(unapproved.ok).toBe(false);
      expect(audit.records.at(-1)?.argv).toBeUndefined(); // never reached the sandbox

      const tables = await harness.invoke("sqlite3.list_tables", { database: "demo.db" }, ctx);
      expect(tables.ok, JSON.stringify(tables)).toBe(true);
      const firstTable = JSON.stringify(tables).match(/"name":"(\w+)"/)?.[1];
      if (!firstTable) throw new Error(`could not find a table in ${JSON.stringify(tables)}`);
      const w = await harness.invoke(
        "sqlite3.execute",
        { database: "demo.db", sql: `DELETE FROM ${firstTable} WHERE rowid = -1` },
        { ...ctx, approved: true },
      );
      expect(w.ok, JSON.stringify(w)).toBe(true);
      expect(audit.records.at(-1)?.sandbox).toMatchObject({
        isolated: true,
        mounts: [{ path: workspaceDir, mode: "rw" }],
      });
    });
  },
);

describe.skipIf(!linux || (!findBwrap() && process.env.CAPFORGE_REQUIRE_SANDBOX_TESTS !== "1"))("bwrap argv", () => {
  const limits = { timeoutMs: 1000, maxOutputBytes: 1000 };
  const exe = existsSync("/usr/bin/bash") ? "/usr/bin/bash" : "/bin/bash";

  it("isolates everything, drops capabilities, clears env, and has no network by default", () => {
    const { args, report } = planBwrap({ executable: exe, args: [], limits }, "/usr/bin/bwrap");
    for (const flag of [
      "--unshare-all",
      "--unshare-user",
      "--disable-userns",
      "--die-with-parent",
      "--new-session",
      "--clearenv",
    ]) {
      expect(args).toContain(flag);
    }
    expect(args.join(" ")).toContain("--cap-drop ALL");
    expect(args).not.toContain("--share-net");
    expect(report).toMatchObject({ provider: "bwrap", isolated: true, network: false, mounts: [] });
    // No host directory is bound wholesale: only individual files from the ELF closure (plus locale data).
    const roTargets = args.flatMap((a, i) => (a === "--ro-bind" ? [args[i + 2]] : []));
    for (const t of roTargets) expect(["/", "/usr", "/etc", "/home", "/lib", "/bin"]).not.toContain(t);
    expect(args.join(" ")).toMatch(/--nproc=\d+ -- /);
  });

  it("shares the network only when asked (network class), and binds rw only when writable", async () => {
    const ws = await mkdtemp(join(tmpdir(), "capforge-sbx-plan-"));
    const net = planBwrap({ executable: exe, args: [], limits, network: true }, "/usr/bin/bwrap");
    expect(net.args).toContain("--share-net");
    const ro = planBwrap(
      { executable: exe, args: [], limits, mounts: [{ path: ws, writable: false }] },
      "/usr/bin/bwrap",
    );
    expect(ro.args.join(" ")).toContain(`--ro-bind ${ws} ${ws}`);
    expect(ro.args.join(" ")).not.toContain(`--bind ${ws}`);
    const rw = planBwrap(
      { executable: exe, args: [], limits, mounts: [{ path: ws, writable: true }] },
      "/usr/bin/bwrap",
    );
    expect(rw.args.join(" ")).toContain(`--bind ${ws} ${ws}`);
  });
});

describe("seccomp syscall tables", () => {
  function headerNumbers(path: string): Map<string, number> {
    const m = new Map<string, number>();
    for (const line of readFileSync(path, "utf8").split("\n")) {
      const hit = /^#define __NR(?:3264)?_(\w+)\s+(\d+)\s*$/.exec(line);
      if (hit?.[1] && hit[2]) m.set(hit[1], Number(hit[2]));
    }
    return m;
  }
  const x86Header = "/usr/include/x86_64-linux-gnu/asm/unistd_64.h";
  const genericHeader = "/usr/include/asm-generic/unistd.h";

  it.skipIf(!existsSync(x86Header))("x86_64 numbers match the kernel headers", () => {
    const h = headerNumbers(x86Header);
    for (const [name, nr] of Object.entries(X86_64)) expect(nr, name).toBe(h.get(name));
  });

  it.skipIf(!existsSync(genericHeader))("aarch64 (asm-generic) numbers match the kernel headers", () => {
    const h = headerNumbers(genericHeader);
    for (const [name, nr] of Object.entries(GENERIC)) expect(nr, name).toBe(h.get(name));
  });

  it("every denied syscall that exists on an architecture has a number there", () => {
    expect(DENIED_SYSCALLS.length).toBeGreaterThan(40);
    expect(Object.keys(X86_64).length).toBeGreaterThan(40);
    expect(Object.keys(GENERIC).length).toBeGreaterThan(30);
    for (const name of Object.keys(X86_64)) expect(DENIED_SYSCALLS, name).toContain(name);
  });
});

describe("ELF reader", () => {
  it("rejects a non-ELF file with SANDBOX_UNAVAILABLE", async () => {
    const dir = await mkdtemp(join(tmpdir(), "capforge-elf-"));
    const f = join(dir, "script.sh");
    await writeFile(f, "#!/bin/sh\necho hi\n");
    expect(() => readElf(f)).toThrow(/cannot build the sandbox filesystem/);
  });

  it.skipIf(!linux || !existsSync("/usr/bin/bash"))("resolves an executable's interpreter and libraries", () => {
    const files = resolveElfClosure("/usr/bin/bash").map((f) => f.path);
    expect(files[0]).toBe("/usr/bin/bash");
    expect(files.some((p) => /ld-linux|ld-musl/.test(p))).toBe(true);
    expect(files.some((p) => /libc\.so/.test(p))).toBe(true);
  });
});

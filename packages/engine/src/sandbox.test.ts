import { existsSync } from "node:fs";
import { execPath } from "node:process";
import { describe, expect, it } from "vitest";
import { runSandboxed } from "./sandbox.ts";

const limits = { timeoutMs: 5_000, maxOutputBytes: 64 * 1024 };
const posix = process.platform !== "win32";
const hasPrlimit = existsSync("/usr/bin/prlimit") || existsSync("/bin/prlimit");

describe("sandbox runner", () => {
  it("passes arguments literally (no shell interpretation)", async () => {
    const r = await runSandboxed({
      executable: execPath,
      args: ["-p", "process.argv.slice(1).join(' ')", "$(id)", "; rm -rf /", "`whoami`"],
      limits,
    });
    expect(r.stdout.trim()).toBe("$(id) ; rm -rf / `whoami`");
  });

  it("rejects non-absolute executables", async () => {
    await expect(runSandboxed({ executable: "echo", args: [], limits })).rejects.toThrow(/absolute/);
  });

  it("does not pass inherited secrets to the child", async () => {
    process.env.CAPFORGE_TEST_SECRET = "s3cr3t";
    const r = await runSandboxed({ executable: execPath, args: ["-p", "JSON.stringify(process.env)"], limits });
    delete process.env.CAPFORGE_TEST_SECRET;
    expect(r.exitCode).toBe(0);
    expect(r.stdout).not.toContain("s3cr3t");
  });

  it.skipIf(!posix)("uses exactly the minimal POSIX environment key set", async () => {
    process.env.CAPFORGE_TEST_SECRET = "s3cr3t";
    const r = await runSandboxed({ executable: "/usr/bin/env", args: [], limits });
    delete process.env.CAPFORGE_TEST_SECRET;
    expect(r.stdout).not.toContain("s3cr3t");
    const keys = r.stdout
      .trim()
      .split("\n")
      .map((l) => l.split("=")[0])
      .sort();
    expect(keys).toEqual(["HOME", "LANG", "LC_ALL", "PATH", "TMPDIR"]);
  });

  it("runs in a fresh scratch directory that is removed afterwards", async () => {
    const r = await runSandboxed({ executable: execPath, args: ["-p", "process.cwd()"], limits });
    const cwd = r.stdout.trim();
    expect(cwd).toMatch(/capforge-run-/);
    expect(existsSync(cwd)).toBe(false);
  });

  it("kills processes that exceed the timeout", async () => {
    const r = await runSandboxed({
      executable: execPath,
      args: ["-e", "setTimeout(() => {}, 10000)"],
      limits: { ...limits, timeoutMs: 200 },
    });
    expect(r.timedOut).toBe(true);
    expect(r.durationMs).toBeLessThan(5_000);
  });

  it("kills processes that exceed the output cap", async () => {
    const r = await runSandboxed({
      executable: execPath,
      args: ["-e", "setInterval(() => process.stdout.write('y\\n'.repeat(1024)), 1)"],
      limits: { ...limits, maxOutputBytes: 4096 },
    });
    expect(r.outputLimitExceeded).toBe(true);
  });

  it.skipIf(!hasPrlimit)("applies an address-space limit via prlimit", async () => {
    const r = await runSandboxed({
      executable: "/usr/bin/jq",
      args: ["-n", "[limit(20000000; repeat(1))] | length"],
      limits: { ...limits, maxMemoryBytes: 64 * 1024 * 1024, cpuSeconds: 5 },
    });
    expect(r.resourceLimitsApplied).toBe(true);
    expect(r.exitCode).not.toBe(0);
  });
});

/**
 * Windows sandbox corpus (ADR-0015): the AppContainer + Job Object provider on a real Windows machine. Targets are
 * programs every Windows install has (cmd.exe, curl.exe from System32) plus the node.exe running the tests.
 *
 * Teeth: where it is safe, the same attempt also runs with the sandbox disabled (the `process` provider) and must
 * SUCCEED there, so a missing sandbox cannot pass. On Windows in CI (CI or CAPFORGE_REQUIRE_SANDBOX_TESTS=1) the suite
 * fails instead of skipping when the sandbox cannot start. Off Windows it is skipped: there is nothing to test.
 */
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:net";
import { homedir, tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import {
  appContainerExecutionProvider,
  type ExecutionProvider,
  ensureWindowsHelper,
  intakeLocalCli,
  leaseDir,
  leaseFileName,
  listLeases,
  probeSandbox,
  resolveChocolateyShim,
  type SandboxRequest,
  type SandboxResult,
  serializeLease,
  sweepWindowsSandboxLeases,
  unsandboxedExecutionProvider,
  writeFileAtomic,
} from "@capforge/engine";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const onWindows = process.platform === "win32";
const SYSTEM32 = join(process.env.SystemRoot ?? "C:\\Windows", "System32");
const CMD = join(SYSTEM32, "cmd.exe");
const CURL = join(SYSTEM32, "curl.exe");
const NODE = process.execPath;

const usable = onWindows ? await probeSandbox("win32") : { ok: false as const, code: "", message: "not Windows" };
if (onWindows && !usable.ok && (process.env.CI || process.env.CAPFORGE_REQUIRE_SANDBOX_TESTS === "1")) {
  throw new Error(`Windows sandbox tests cannot run in CI: ${usable.message}. Refusing to pass vacuously.`);
}
if (onWindows && !usable.ok) console.warn(`[windows sandbox corpus] SKIPPED locally: ${usable.message}`);

const limits = { timeoutMs: 15_000, maxOutputBytes: 256 * 1024, maxMemoryBytes: 512 * 1024 * 1024, cpuSeconds: 10 };
const SECRET = `capforge-secret-${process.pid}-${Date.now()}`;
let secretDir = "";
let workspace = "";
let server: Server;
let port = 0;
let connections = 0;

beforeAll(async () => {
  if (!usable.ok) return;
  secretDir = await mkdtemp(join(homedir(), ".capforge-escape-"));
  await writeFile(join(secretDir, "secret.txt"), `${SECRET}\r\n`);
  workspace = await mkdtemp(join(tmpdir(), "capforge-escape-ws-"));
  await writeFile(join(workspace, "data.txt"), "workspace data\r\n");
  server = createServer((s) => {
    connections++;
    s.end("hello\n");
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  port = (server.address() as { port: number }).port;
});

afterAll(async () => {
  if (!usable.ok) return;
  server?.close();
  await rm(secretDir, { recursive: true, force: true });
  await rm(workspace, { recursive: true, force: true });
});

const run = (
  provider: ExecutionProvider,
  executable: string,
  args: string[],
  extra: Partial<SandboxRequest> = {},
): Promise<SandboxResult> => provider.run({ executable, args, limits, ...extra });
// cmd.exe does not understand backslash-escaped quotes, so command lines below avoid embedded quotes; the paths
// involved (profile, temp, System32) contain no spaces on the Windows CI runner.
const cmd = (provider: ExecutionProvider, line: string, extra: Partial<SandboxRequest> = {}) =>
  run(provider, CMD, ["/d", "/c", line], extra);
const node = (provider: ExecutionProvider, script: string, extra: Partial<SandboxRequest> = {}) =>
  run(provider, NODE, ["-e", script], extra);
const diag = (r: SandboxResult) =>
  `exit=${r.exitCode} timedOut=${r.timedOut} ms=${r.durationMs} stdout=${r.stdout.slice(0, 600)} stderr=${r.stderr.slice(0, 1200)}`;
const out = (r: SandboxResult) => `${r.stdout}${r.stderr}`;
const sb = appContainerExecutionProvider;
const un = unsandboxedExecutionProvider;
/** Per-run AppContainer SIDs (S-1-15-2- followed by seven sub-authorities); excludes ALL APPLICATION PACKAGES. */
const RUN_SID = /S-1-15-2-\d+-\d+-\d+-\d+-\d+-\d+-\d+/;
const acl = (p: string) => execFileSync(join(SYSTEM32, "icacls.exe"), [p], { encoding: "utf8" });

describe.skipIf(!usable.ok)("Windows sandbox corpus (AppContainer + Job Object)", () => {
  it("runs a program, captures output and exit code, and reports the sandbox", async () => {
    const r = await cmd(sb, "echo hello-from-sandbox& exit 7");
    expect(r.stdout).toContain("hello-from-sandbox");
    expect(r.exitCode).toBe(7);
    expect(r.sandbox).toMatchObject({ provider: "appcontainer", isolated: true, network: false, seccomp: false });
    expect(r.resourceLimitsApplied).toBe(true);
  });

  it("passes stdin through", async () => {
    const r = await run(sb, NODE, ["-e", "process.stdin.pipe(process.stdout)"], { stdin: "piped-input" });
    expect(r.stdout).toContain("piped-input");
  });

  it("cannot read a planted secret in the user profile (teeth: unsandboxed can)", async () => {
    const line = `type ${join(secretDir, "secret.txt")}`;
    expect(out(await cmd(sb, line, { mounts: [{ path: workspace, writable: false }] }))).not.toContain(SECRET);
    expect(out(await cmd(un, line))).toContain(SECRET);
  });

  it("cannot list the user profile directory (teeth: unsandboxed can)", async () => {
    const line = `dir /b ${secretDir}`;
    expect(out(await cmd(sb, line))).not.toContain("secret.txt");
    expect(out(await cmd(un, line))).toContain("secret.txt");
  });

  it("cannot write outside its directories (teeth: unsandboxed can)", async () => {
    const target = join(secretDir, "written-by-target.txt");
    await cmd(sb, `echo pwned> ${target}`, { mounts: [{ path: workspace, writable: true }] });
    expect(existsSync(target)).toBe(false);
    await cmd(un, `echo pwned> ${target}`);
    expect(existsSync(target)).toBe(true);
    await rm(target);
  });

  it("writes into its scratch directory, which is removed afterwards", async () => {
    const r = await cmd(sb, "echo scratch-ok> s.txt && type s.txt && cd");
    expect(r.stdout).toContain("scratch-ok");
    const cwd = r.stdout.trim().split(/\r?\n/).at(-1) ?? "";
    expect(cwd).toMatch(/capforge-run-/);
    expect(existsSync(cwd)).toBe(false);
  });

  it("a read-only mount is readable but not writable; a writable mount is writable", async () => {
    const ro = await cmd(sb, `type ${join(workspace, "data.txt")} & echo x> ${join(workspace, "ro-write.txt")}`, {
      mounts: [{ path: workspace, writable: false }],
    });
    expect(ro.stdout).toContain("workspace data");
    expect(existsSync(join(workspace, "ro-write.txt"))).toBe(false);
    await cmd(sb, `echo rw-ok> ${join(workspace, "rw-write.txt")}`, {
      mounts: [{ path: workspace, writable: true }],
    });
    expect(await readFile(join(workspace, "rw-write.txt"), "utf8")).toContain("rw-ok");
  });

  it("removes its ACL grants from the executable and the workspace afterwards", async () => {
    await node(sb, "0", { mounts: [{ path: workspace, writable: true }] });
    expect(acl(workspace)).not.toMatch(RUN_SID);
    expect(acl(NODE)).not.toMatch(RUN_SID);
  });

  it("cannot reach a server on 127.0.0.1 (teeth: unsandboxed can)", async () => {
    const before = connections;
    const url = `http://127.0.0.1:${port}/`;
    const r = await run(sb, CURL, ["-sS", "--max-time", "5", url]);
    expect(r.stdout).not.toContain("hello");
    expect(connections).toBe(before);
    await run(un, CURL, ["-sS", "--max-time", "5", url]);
    expect(connections).toBe(before + 1);
  });

  it("has no internet without the network class, and gets it with network: true (internetClient)", async () => {
    const args = ["-sS", "--max-time", "10", "-o", "NUL", "-w", "HTTP:%{http_code}", "https://www.microsoft.com/"];
    const denied = await run(sb, CURL, args);
    expect(denied.stdout).not.toMatch(/HTTP:[1-5]\d\d/);
    expect(denied.exitCode).not.toBe(0);
    const allowed = await run(sb, CURL, args, { network: true });
    if (!/HTTP:[1-5]\d\d/.test(allowed.stdout)) {
      // No response even with the capability. If the same request fails without any sandbox, the runner has no internet
      // and this half of the test cannot say anything about the sandbox; report that instead of blaming the sandbox.
      const control = await run(un, CURL, args);
      console.warn(
        `[windows sandbox corpus] network: true gave no HTTP response; unsandboxed control: ${diag(control)}`,
      );
      expect(allowed.stdout, `sandboxed: ${diag(allowed)}; unsandboxed control: ${diag(control)}`).toMatch(
        /HTTP:[1-5]\d\d/,
      );
    }
    expect(allowed.sandbox.network).toBe(true);
  });

  it("does not inherit the caller's environment", async () => {
    process.env.CAPFORGE_SECRET_PROBE = SECRET;
    try {
      expect(out(await cmd(sb, "set"))).not.toContain(SECRET);
    } finally {
      delete process.env.CAPFORGE_SECRET_PROBE;
    }
  });

  it("caps the number of processes at 32: a 40-deep chain of cmd.exe fails, a 10-deep one works (teeth: unsandboxed 40 works)", async () => {
    // Each cmd waits for the next one, so a chain of N keeps N processes alive at once.
    const chain = (n: number) => `${"cmd /d /c ".repeat(n - 1)}echo deep-end`;
    const deep = await cmd(sb, chain(40));
    expect(deep.stdout, diag(deep)).not.toContain("deep-end");
    const shallow = await cmd(sb, chain(10));
    expect(shallow.stdout, diag(shallow)).toContain("deep-end");
    expect((await cmd(un, chain(40))).stdout).toContain("deep-end");
  });

  it("enforces the memory limit (teeth: unsandboxed allocates)", async () => {
    const script =
      "const a = []; for (let i = 0; i < 24; i++) a.push(Buffer.alloc(32 * 1024 * 1024, 1)); console.log('ALLOC_OK');";
    const small = { ...limits, maxMemoryBytes: 256 * 1024 * 1024 };
    expect((await node(sb, script, { limits: small })).stdout).not.toContain("ALLOC_OK");
    expect((await node(un, script, { limits: small })).stdout).toContain("ALLOC_OK");
  });

  it("enforces the CPU-time limit well before the wall-clock timeout", async () => {
    const r = await node(sb, "for (;;) {}", { limits: { ...limits, cpuSeconds: 2, timeoutMs: 30_000 } });
    expect(r.timedOut).toBe(false);
    expect(r.exitCode).not.toBe(0);
    expect(r.durationMs).toBeLessThan(20_000);
  });

  it("on timeout the whole job is killed, including a background grandchild that holds the output pipe", async () => {
    // The grandchild (start /b) shares stdout and busy-loops for minutes. If it survived the timeout, the output pipe
    // would stay open and the run would only end when the Node-side backstop fires (timeout + 15 s).
    const line = "start /b cmd /d /c for /L %i in (1,1,500000000) do @rem & for /L %j in (1,1,500000000) do @rem";
    const r = await cmd(sb, line, { limits: { ...limits, timeoutMs: 3_000 } });
    expect(r.timedOut, diag(r)).toBe(true);
    expect(r.durationMs, diag(r)).toBeLessThan(10_000);
  });

  it("fails closed: a missing executable or mount is SANDBOX_FAILED and nothing runs", async () => {
    await expect(cmd(sb, "echo x", { executable: "C:\\nonexistent\\nope.exe" })).rejects.toMatchObject({
      code: "SANDBOX_FAILED",
    });
    await expect(
      cmd(sb, "echo should-not-run", { mounts: [{ path: join(workspace, "missing-dir"), writable: false }] }),
    ).rejects.toMatchObject({ code: "SANDBOX_FAILED" });
  });

  it("known gap (documented in ADR-0015): files Windows grants to ALL APPLICATION PACKAGES stay readable", async () => {
    const r = await cmd(sb, `type ${join(SYSTEM32, "drivers", "etc", "hosts")}`);
    expect(r.stdout.toLowerCase()).toContain("localhost");
  });
});

/** The Chocolatey shim for `name` on PATH, if the tool on PATH is one (GitHub's windows-latest runner installs both). */
function chocolateyShim(name: string): string | undefined {
  if (!onWindows) return undefined;
  // PATH first, then the default Chocolatey bin directory.
  const dirs = [...(process.env.PATH ?? process.env.Path ?? "").split(delimiter), "C:\\ProgramData\\chocolatey\\bin"];
  for (const dir of dirs) {
    if (!dir) continue;
    const p = join(dir, `${name}.exe`);
    if (existsSync(p) && resolveChocolateyShim(p).kind !== "not-shim") return p;
  }
  return undefined;
}
const JQ_SHIM = chocolateyShim("jq");
const SQLITE_SHIM = chocolateyShim("sqlite3");
if (onWindows && usable.ok && process.env.CI && (!JQ_SHIM || !SQLITE_SHIM)) {
  throw new Error(
    `Windows CI must have Chocolatey shims for jq and sqlite3 on PATH (jq: ${JQ_SHIM}, sqlite3: ${SQLITE_SHIM}). Refusing to pass vacuously.`,
  );
}

describe.skipIf(!usable.ok)("Windows sandbox: Chocolatey-installed jq and sqlite3", () => {
  it.skipIf(!JQ_SHIM)(
    "intake pins the real jq.exe behind the Chocolatey shim, and it runs inside the sandbox",
    async () => {
      const shim = JQ_SHIM as string;
      const resolved = resolveChocolateyShim(shim);
      expect(resolved.kind).toBe("resolved");
      const real = (resolved as { target: string }).target;
      const t = await intakeLocalCli({ kind: "local-cli", command: shim });
      expect(t.executablePath?.toLowerCase()).toBe(real.toLowerCase());
      // Called by the shim path, as a package pinned before shim resolution would: the sandbox resolves it too.
      for (const exe of [shim, real]) {
        const v = await run(sb, exe, ["--version"]);
        expect(v.stdout, diag(v)).toMatch(/^jq-\d/);
        expect(v.exitCode, diag(v)).toBe(0);
        const r = await run(sb, exe, ["-c", ".a"], { stdin: '{"a":[1,2]}' });
        expect(r.stdout.trim(), diag(r)).toBe("[1,2]");
      }
    },
  );

  it.skipIf(!SQLITE_SHIM)(
    "intake pins the real sqlite3.exe behind the Chocolatey shim, and it runs inside the sandbox",
    async () => {
      const shim = SQLITE_SHIM as string;
      const resolved = resolveChocolateyShim(shim);
      expect(resolved.kind).toBe("resolved");
      const t = await intakeLocalCli({ kind: "local-cli", command: shim });
      expect(t.executablePath?.toLowerCase()).toBe((resolved as { target: string }).target.toLowerCase());
      for (const exe of [shim, t.executablePath as string]) {
        const v = await run(sb, exe, ["-version"]);
        expect(v.stdout, diag(v)).toMatch(/^3\.\d+/);
        const r = await run(sb, exe, [":memory:", "select 6 * 7;"]);
        expect(r.stdout.trim(), diag(r)).toBe("42");
      }
    },
  );

  it.skipIf(!JQ_SHIM || !SQLITE_SHIM)(
    "the resolved tools stay confined: no read of the user profile, no write outside scratch (teeth: unsandboxed can)",
    async () => {
      const jq = JQ_SHIM as string;
      const sq = SQLITE_SHIM as string;
      const secret = join(secretDir, "secret.txt");
      // `--rawfile` makes jq read the file itself and put its contents in the output.
      const readArgs = ["-n", "--rawfile", "s", secret, "$s"];
      const jqRead = await run(sb, jq, readArgs);
      expect(out(jqRead), diag(jqRead)).not.toContain(SECRET);
      expect(jqRead.exitCode, diag(jqRead)).not.toBe(0);
      expect(out(await run(un, jq, readArgs))).toContain(SECRET);

      // sqlite3 creates the database file it is asked to open.
      const written = join(secretDir, "written-by-tool.db");
      await run(sb, sq, [written, "create table t(x);"], { mounts: [{ path: workspace, writable: true }] });
      expect(existsSync(written)).toBe(false);
      await run(un, sq, [written, "create table t(x);"]);
      expect(existsSync(written)).toBe(true);
      await rm(written);

      // Grants on the real executable are removed after the call, and the shim itself is never granted.
      const real = (resolveChocolateyShim(jq) as { target: string }).target;
      await run(sb, jq, ["--version"]);
      expect(acl(real)).not.toMatch(RUN_SID);
      expect(acl(jq)).not.toMatch(RUN_SID);
    },
  );
});

describe.skipIf(!usable.ok)("Windows sandbox: concurrency and crash-leftover cleanup", () => {
  const leases = leaseDir();
  const leaseFiles = async () => (await listLeases(leases)).leases;

  it("runs concurrent calls on the same executable and mount without losing each other's ACL changes", async () => {
    const shared = await mkdtemp(join(tmpdir(), "capforge-conc-"));
    try {
      await writeFile(join(shared, "data.txt"), "shared-data\r\n");
      const n = 8;
      const results = await Promise.all(
        Array.from({ length: n }, (_, i) =>
          cmd(
            sb,
            `type ${join(shared, "data.txt")} & echo call-${i}> ${join(shared, `out-${i}.txt`)} & echo done-${i}`,
            {
              mounts: [{ path: shared, writable: true }],
              limits: { ...limits, timeoutMs: 60_000 },
            },
          ),
        ),
      );
      for (const [i, r] of results.entries()) {
        expect(r.stdout, diag(r)).toContain("shared-data");
        expect(r.stdout, diag(r)).toContain(`done-${i}`);
        expect(r.exitCode, diag(r)).toBe(0);
        expect(await readFile(join(shared, `out-${i}.txt`), "utf8")).toContain(`call-${i}`);
        expect(r.sandbox).toMatchObject({ provider: "appcontainer", isolated: true });
      }
      // No per-run SID is left on the shared executable or the shared mount.
      expect(acl(shared)).not.toMatch(RUN_SID);
      expect(acl(CMD)).not.toMatch(RUN_SID);
      expect(await leaseFiles()).toEqual([]);
    } finally {
      await rm(shared, { recursive: true, force: true });
    }
  }, 120_000);

  it("removes the leftovers of a crashed call and leaves a live call's lease alone", async () => {
    const helper = await ensureWindowsHelper();
    const base = await mkdtemp(join(tmpdir(), "capforge-crash-"));
    const deadProfile = `CAPFORGE.Run.${randomBytes(8).toString("hex")}`;
    const liveProfile = `CAPFORGE.Run.${randomBytes(8).toString("hex")}`;
    const target = join(base, "granted-target.txt");
    const scratch = await mkdtemp(join(tmpdir(), "capforge-run-"));
    const control = await mkdtemp(join(tmpdir(), "capforge-ctl-"));
    const liveScratch = await mkdtemp(join(tmpdir(), "capforge-run-"));
    const helperRun = (args: string[]) => execFileSync(helper, args, { encoding: "utf8", env: { ...process.env } });
    try {
      await writeFile(target, "target\r\n");
      await writeFile(join(scratch, "left.txt"), "leftover\r\n");
      // Simulate a crash: profile created and ACE granted, nothing cleaned up.
      const sid = helperRun([
        "--grant-only",
        "--profile",
        deadProfile,
        "--grant-rw",
        target,
        "--grant-rw",
        scratch,
      ]).trim();
      expect(sid).toMatch(/^S-1-15-2-/);
      expect(acl(target)).toMatch(RUN_SID);
      const packages = join(process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local"), "Packages");
      const profileDir = join(packages, deadProfile);
      const profileDirExisted = existsSync(profileDir);

      // A process that has certainly exited: its pid is dead (unless reused, which the creation time detects only
      // if recorded; record a creation time that cannot match).
      const exited = execFileSync(CMD, ["/d", "/c", "echo %%%%"], { encoding: "utf8" });
      void exited;
      const deadPid = await new Promise<number>((resolve, reject) => {
        const child = spawn(CMD, ["/d", "/c", "exit 0"], { stdio: "ignore" });
        child.on("error", reject);
        child.on("exit", () => resolve(child.pid as number));
      });

      await mkdir(leases, { recursive: true });
      const deadLease = {
        version: 1 as const,
        profileName: deadProfile,
        grantedPaths: [target, scratch],
        scratchDir: scratch,
        controlDir: control,
        ownerPid: deadPid,
        ownerStart: "1",
        createdAt: new Date().toISOString(),
      };
      await writeFileAtomic(join(leases, leaseFileName(deadProfile)), serializeLease(deadLease));
      const liveLease = {
        ...deadLease,
        profileName: liveProfile,
        grantedPaths: [liveScratch],
        scratchDir: liveScratch,
        controlDir: liveScratch,
        ownerPid: process.pid,
        ownerStart: helperRun(["--proc-start", String(process.pid)]).trim(),
      };
      await writeFileAtomic(join(leases, leaseFileName(liveProfile)), serializeLease(liveLease));

      const report = await sweepWindowsSandboxLeases(helper, leases);
      expect(report).toBeDefined();
      expect(report?.cleaned).toContain(deadProfile);
      expect(report?.live).toContain(liveProfile);

      expect(acl(target)).not.toContain(sid);
      expect(acl(target)).not.toMatch(RUN_SID);
      expect(existsSync(scratch)).toBe(false);
      expect(existsSync(control)).toBe(false);
      expect(existsSync(join(leases, leaseFileName(deadProfile)))).toBe(false);
      // The profile folder must have been there before the sweep, otherwise its absence afterwards proves nothing.
      expect(profileDirExisted, `profile folder ${profileDir}`).toBe(true);
      expect(existsSync(profileDir)).toBe(false);

      // The live control lease and its directory are untouched.
      expect(existsSync(join(leases, leaseFileName(liveProfile)))).toBe(true);
      expect(existsSync(liveScratch)).toBe(true);
    } finally {
      await rm(join(leases, leaseFileName(liveProfile)), { force: true });
      await rm(join(leases, leaseFileName(deadProfile)), { force: true });
      try {
        execFileSync(helper, ["--cleanup", "--profile", deadProfile, "--path", target], { stdio: "ignore" });
        execFileSync(helper, ["--cleanup", "--profile", liveProfile], { stdio: "ignore" });
      } catch {
        /* best effort */
      }
      await rm(liveScratch, { recursive: true, force: true });
      await rm(scratch, { recursive: true, force: true });
      await rm(control, { recursive: true, force: true });
      await rm(base, { recursive: true, force: true });
    }
  }, 120_000);

  it("a normal call leaves no lease behind", async () => {
    await cmd(sb, "echo lease-check");
    expect(await leaseFiles()).toEqual([]);
  });
});

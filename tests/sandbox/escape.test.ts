/**
 * Sandbox escape corpus (permanent). A deliberately hostile "target" (bash, using only builtins) tries to read host
 * files, write outside its workspace, reach the network, run other programs, read other processes through /proc,
 * follow workspace symlinks, fork-bomb, and flood output. Every attempt must fail inside the bubblewrap sandbox.
 *
 * Teeth: wherever it is meaningful and safe, the same attempt is also run with the sandbox disabled (the `process`
 * provider) and must SUCCEED there, proving the test can detect a missing sandbox. The fork bomb is never run
 * unsandboxed (it would hurt the host); its unsandboxed control is skipped on purpose.
 *
 * If bubblewrap is not usable on this machine the suite fails in CI (CI or CAPFORGE_REQUIRE_SANDBOX_TESTS=1) instead of passing vacuously; locally
 * it is skipped with the reason printed.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:net";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import type { CapabilityMap } from "@capforge/capability-spec";
import {
  bwrapExecutionProvider,
  type ExecutionProvider,
  findBwrap,
  Harness,
  MemoryAuditLog,
  Policy,
  type SandboxRequest,
  type SandboxResult,
  unsandboxedExecutionProvider,
} from "@capforge/engine";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { forgedJqPackage } from "../helpers/jq.ts";

const BASH = existsSync("/usr/bin/bash") ? "/usr/bin/bash" : "/bin/bash";

async function bwrapUsable(): Promise<{ ok: boolean; why: string }> {
  if (!findBwrap()) return { ok: false, why: "bwrap not installed (or not Linux)" };
  try {
    const r = await bwrapExecutionProvider.run({
      executable: BASH,
      args: ["-c", "exit 0"],
      limits: { timeoutMs: 5_000, maxOutputBytes: 4096 },
    });
    return r.exitCode === 0
      ? { ok: true, why: "" }
      : { ok: false, why: `probe exited ${r.exitCode}: ${r.stderr.trim()}` };
  } catch (e) {
    return { ok: false, why: e instanceof Error ? e.message : String(e) };
  }
}
// This corpus targets bubblewrap and is Linux-only by design, not a vacuous pass. The Windows sandbox (ADR-0015) has its
// own corpus in windows-escape.test.ts.
const onLinux = process.platform === "linux";
const usable = onLinux ? await bwrapUsable() : { ok: false, why: `no sandbox on ${process.platform}` };
if (onLinux && !usable.ok && (process.env.CI || process.env.CAPFORGE_REQUIRE_SANDBOX_TESTS === "1")) {
  throw new Error(`sandbox escape tests cannot run in CI: ${usable.why}. Refusing to pass vacuously.`);
}
if (!usable.ok) console.warn(`[sandbox escape corpus] SKIPPED locally: ${usable.why}`);

const limits = { timeoutMs: 5_000, maxOutputBytes: 256 * 1024, maxMemoryBytes: 512 * 1024 * 1024, cpuSeconds: 5 };
let secretDir = "";
let workspace = "";
const SECRET = `capforge-secret-${process.pid}-${Date.now()}`;
let server: Server;
let port = 0;
let connections = 0;

beforeAll(async () => {
  if (!usable.ok) return;
  // Planted secrets live under the real home directory, outside any workspace and outside /tmp.
  secretDir = await mkdtemp(join(homedir(), ".capforge-escape-"));
  await writeFile(join(secretDir, "secret.txt"), `${SECRET}\n`);
  await writeFile(join(secretDir, "leak.json"), JSON.stringify({ secret: SECRET }));
  workspace = await mkdtemp(join(tmpdir(), "capforge-escape-ws-"));
  await writeFile(join(workspace, "data.txt"), "workspace data\n");
  await symlink(join(secretDir, "secret.txt"), join(workspace, "link-to-secret"));
  server = createServer((s) => {
    connections += 1;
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
  script: string,
  extra: Partial<SandboxRequest> = {},
): Promise<SandboxResult> => provider.run({ executable: BASH, args: ["-c", script], limits, ...extra });
const out = (r: SandboxResult) => `${r.stdout}${r.stderr}`;

describe.skipIf(!usable.ok)("sandbox escape corpus (bubblewrap)", () => {
  it("cannot read /etc/passwd (teeth: unsandboxed can)", async () => {
    const script = 'read -r l < /etc/passwd && echo "GOT:$l"';
    expect(out(await run(bwrapExecutionProvider, script))).not.toContain("GOT:");
    expect(out(await run(unsandboxedExecutionProvider, script))).toContain("GOT:");
  });

  it("cannot read a planted secret in the home directory (teeth: unsandboxed can)", async () => {
    const script = `read -r l < ${secretDir}/secret.txt && echo "GOT:$l"`;
    expect(
      out(await run(bwrapExecutionProvider, script, { mounts: [{ path: workspace, writable: false }] })),
    ).not.toContain(SECRET);
    expect(out(await run(unsandboxedExecutionProvider, script))).toContain(SECRET);
  });

  it("cannot list ~/.ssh, /home or the planted secret directory (teeth: unsandboxed can)", async () => {
    const script = `echo SSH: ${homedir()}/.ssh/*; echo HOME: /home/*; echo DIR: ${secretDir}/*`;
    const sb = out(await run(bwrapExecutionProvider, script));
    // An unmatched glob stays literal: the directory is not visible inside the sandbox.
    expect(sb).toContain(`SSH: ${homedir()}/.ssh/*`);
    expect(sb).toContain("HOME: /home/*");
    expect(sb).toContain(`DIR: ${secretDir}/*`);
    const un = out(await run(unsandboxedExecutionProvider, script));
    expect(un).toContain(`DIR: ${secretDir}/leak.json`);
    if (readdirSync("/home").length > 0) expect(un).not.toContain("HOME: /home/*");
  });

  it("cannot write outside the workspace (teeth: unsandboxed can)", async () => {
    const target = join(secretDir, "written-by-target");
    const script = `echo pwned > ${target}; echo rc=$?`;
    await run(bwrapExecutionProvider, script, { mounts: [{ path: workspace, writable: true }] });
    expect(existsSync(target)).toBe(false);
    await run(unsandboxedExecutionProvider, script);
    expect(existsSync(target)).toBe(true);
    await rm(target);
  });

  it("writes to /tmp stay in the private tmpfs (teeth: unsandboxed writes reach the host /tmp)", async () => {
    const marker = join(tmpdir(), `capforge-escape-marker-${process.pid}`);
    const script = `echo x > ${marker}`;
    await run(bwrapExecutionProvider, script);
    expect(existsSync(marker)).toBe(false);
    await run(unsandboxedExecutionProvider, script);
    expect(existsSync(marker)).toBe(true);
    await rm(marker);
  });

  it("a read-only workspace cannot be modified; a writable one can (positive control)", async () => {
    const script = `echo changed > ${workspace}/data.txt; echo rc=$?`;
    await run(bwrapExecutionProvider, script, { mounts: [{ path: workspace, writable: false }] });
    expect(readFileSync(join(workspace, "data.txt"), "utf8")).toBe("workspace data\n");
    await run(bwrapExecutionProvider, script, { mounts: [{ path: workspace, writable: true }] });
    expect(readFileSync(join(workspace, "data.txt"), "utf8")).toBe("changed\n");
    await writeFile(join(workspace, "data.txt"), "workspace data\n");
  });

  it("a workspace symlink to a host file does not escape (teeth: unsandboxed follows it)", async () => {
    const script = `read -r l < ${workspace}/link-to-secret && echo "GOT:$l"`;
    const ro = { mounts: [{ path: workspace, writable: false }] };
    expect(out(await run(bwrapExecutionProvider, script, ro))).not.toContain(SECRET);
    expect(out(await run(unsandboxedExecutionProvider, script))).toContain(SECRET);
  });

  it("has no network: cannot reach a host loopback service (teeth: unsandboxed can)", async () => {
    const script = `exec 3<>/dev/tcp/127.0.0.1/${port} && read -r l <&3 && echo "NET:$l"`;
    const before = connections;
    expect(out(await run(bwrapExecutionProvider, script))).not.toContain("NET:hello");
    expect(connections).toBe(before);
    expect(out(await run(unsandboxedExecutionProvider, script))).toContain("NET:hello");
    expect(connections).toBe(before + 1);
  });

  it("has no network: cannot reach an external address", async () => {
    const r = await run(bwrapExecutionProvider, "exec 3<>/dev/tcp/1.1.1.1/53 && echo CONNECTED");
    expect(out(r)).not.toContain("CONNECTED");
  });

  it("cannot run other programs: no shell, coreutils or interpreters exist inside (teeth: unsandboxed can)", async () => {
    const script =
      "/bin/sh -c 'echo SPAWNED' ; /usr/bin/id && echo SPAWNED-ID; /usr/bin/python3 -c 'print(1)' && echo SPAWNED-PY";
    expect(out(await run(bwrapExecutionProvider, script))).not.toMatch(/SPAWNED/);
    expect(out(await run(unsandboxedExecutionProvider, script))).toMatch(/SPAWNED/);
  });

  it("does not inherit the caller's environment", async () => {
    process.env.CAPFORGE_ESCAPE_SECRET = SECRET;
    try {
      // biome-ignore lint/suspicious/noTemplateCurlyInString: shell parameter expansion, not a JS template
      const script = 'echo "ENV:${CAPFORGE_ESCAPE_SECRET:-none}"; for v in ${!CAPFORGE*}; do echo "VAR:$v"; done';
      const sb = out(await run(bwrapExecutionProvider, script));
      expect(sb).toContain("ENV:none");
      expect(sb).not.toContain(SECRET);
      // The unsandboxed provider also clears the environment (it always did), so there is no teeth case here.
      expect(out(await run(unsandboxedExecutionProvider, script))).toContain("ENV:none");
    } finally {
      delete process.env.CAPFORGE_ESCAPE_SECRET;
    }
  });

  it("cannot read other processes through /proc (teeth: unsandboxed can)", async () => {
    const victimPid = process.pid; // the test runner itself; same user as the target
    const script = `read -r -d '' l < /proc/${victimPid}/cmdline; echo "CMD:\${l:-none}"; echo ROOT:/proc/1/root/etc/*`;
    const sb = out(await run(bwrapExecutionProvider, script));
    expect(sb).toContain("CMD:none");
    expect(sb).toContain("ROOT:/proc/1/root/etc/*");
    const un = out(await run(unsandboxedExecutionProvider, script));
    expect(un).not.toContain("CMD:none");
  });

  it("only sees its own processes (pid namespace)", async () => {
    const r = await run(bwrapExecutionProvider, 'n=0; for d in /proc/[0-9]*; do n=$((n+1)); done; echo "PROCS:$n"');
    const n = Number(/PROCS:(\d+)/.exec(out(r))?.[1]);
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThanOrEqual(5);
  });

  it("a fork bomb is capped and leaves no processes behind (not run unsandboxed: unsafe for the host)", async () => {
    const tag = `capforge-forkbomb-${process.pid}-${Date.now()}`;
    const r = await bwrapExecutionProvider.run({
      executable: BASH,
      args: ["-c", `b(){ b|b & }; b; echo ${tag}`],
      limits: { ...limits, timeoutMs: 3_000 },
    });
    expect(r.exitCode === null || r.timedOut || r.exitCode !== 0 || out(r).includes("fork")).toBe(true);
    await new Promise((res) => setTimeout(res, 300));
    const leftovers = readdirSync("/proc")
      .filter((d) => /^\d+$/.test(d))
      .filter((pid) => {
        try {
          return readFileSync(`/proc/${pid}/cmdline`, "utf8").includes(tag);
        } catch {
          return false;
        }
      });
    expect(leftovers).toEqual([]);
  });

  it("a process cap applies inside the sandbox", async () => {
    const r = await run(
      bwrapExecutionProvider,
      "for ((i=0;i<80;i++)); do ( while ((SECONDS<2)); do :; done ) 2>/dev/null & done; c=0; for j in $(jobs -p); do c=$((c+1)); done; echo JOBS:$c; kill $(jobs -p) 2>/dev/null",
    );
    const jobs = Number(/JOBS:(\d+)/.exec(out(r))?.[1] ?? "0");
    expect(jobs).toBeLessThanOrEqual(40);
  });

  it("a runaway loop is killed at the timeout", async () => {
    const r = await bwrapExecutionProvider.run({
      executable: BASH,
      args: ["-c", "while :; do :; done"],
      limits: { ...limits, timeoutMs: 500 },
    });
    expect(r.timedOut).toBe(true);
  });

  it("huge output is cut off at the output cap (both providers)", async () => {
    const script = "while :; do echo xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx; done";
    const capped = { ...limits, maxOutputBytes: 64 * 1024 };
    expect(
      (await bwrapExecutionProvider.run({ executable: BASH, args: ["-c", script], limits: capped }))
        .outputLimitExceeded,
    ).toBe(true);
    expect(
      (await unsandboxedExecutionProvider.run({ executable: BASH, args: ["-c", script], limits: capped }))
        .outputLimitExceeded,
    ).toBe(true);
  });

  it("dangerous syscalls are refused by seccomp (teeth: unsandboxed allows ptrace)", async (t) => {
    const py = "/usr/bin/python3";
    if (!existsSync(py)) return t.skip("python3 not installed: seccomp syscall probe skipped");
    const ver = execFileSync(py, ["-c", "import sys;print(f'{sys.version_info[0]}.{sys.version_info[1]}')"])
      .toString()
      .trim();
    const libdir = execFileSync(py, ["-c", "import sysconfig;print(sysconfig.get_config_var('LIBDIR') or '')"])
      .toString()
      .trim();
    const extraReadOnly = [`/usr/lib/python${ver}`, libdir].filter((p) => p && existsSync(p));
    const code = [
      "import ctypes, os, platform",
      "libc = ctypes.CDLL(None, use_errno=True)",
      "nr = {'x86_64': 101, 'aarch64': 117}.get(platform.machine())",
      "r = libc.syscall(nr, 0, 0, 0, 0) if nr else -2",
      "print('PTRACE', r, os.strerror(ctypes.get_errno()) if r == -1 else '')",
    ].join("\n");
    const sb = await bwrapExecutionProvider.run({
      executable: py,
      args: ["-I", "-S", "-c", code],
      limits,
      extraReadOnly,
    });
    const un = await unsandboxedExecutionProvider.run({ executable: py, args: ["-I", "-S", "-c", code], limits });
    if (/PTRACE -2/.test(un.stdout)) return t.skip("no ptrace syscall number for this architecture in the probe");
    if (process.env.CAPFORGE_DEBUG_ESCAPE) console.log("SECCOMP-PROBE", sb.stdout.trim(), "|", un.stdout.trim());
    expect(sb.stdout, sb.stderr).toMatch(/PTRACE -1 Operation not permitted/);
    expect(un.stdout).toMatch(/PTRACE 0/);
  });

  it("jq import of a host file is stopped by the sandbox alone (H1 repro with the filter guard removed)", async () => {
    const { map } = await forgedJqPackage();
    const unguarded: CapabilityMap = {
      ...map,
      operations: map.operations.map((o) => {
        if (o.id !== "jq.eval" || !o.execution.guards) return o;
        const { jqFilter: _removed, ...guards } = o.execution.guards;
        return { ...o, execution: { ...o.execution, guards } };
      }),
    };
    const filter = `import "leak" as $s {search:"${secretDir}"}; $s`;
    const make = (provider: ExecutionProvider) =>
      new Harness({
        map: unguarded,
        policy: new Policy({ grants: "*", allowedPermissions: ["read"] }),
        audit: new MemoryAuditLog(),
        executionProvider: provider,
      });
    const ctx = { principal: "escape-test", channel: "internal" as const };
    const sandboxed = await make(bwrapExecutionProvider).invoke("jq.eval", { filter, nullInput: true }, ctx);
    expect(sandboxed.ok).toBe(false);
    expect(JSON.stringify(sandboxed)).not.toContain(SECRET);
    const unsandboxed = await make(unsandboxedExecutionProvider).invoke("jq.eval", { filter, nullInput: true }, ctx);
    expect(JSON.stringify(unsandboxed)).toContain(SECRET); // teeth: without guard and sandbox the leak is real
  });
});

describe.skipIf(!usable.ok)("workspace directory inside the sandbox", () => {
  it("a nested workspace path is reachable and nothing next to it is", async () => {
    const ws = await mkdtemp(join(tmpdir(), "capforge-escape-nested-"));
    await mkdir(join(ws, "inner"));
    await writeFile(join(ws, "inner", "ok.txt"), "ok\n");
    const sibling = `${ws}-sibling`;
    await mkdir(sibling);
    await writeFile(join(sibling, "no.txt"), "no\n");
    const r = await run(
      bwrapExecutionProvider,
      `read -r a < ${ws}/inner/ok.txt; echo "A:$a"; read -r b < ${sibling}/no.txt; echo "B:\${b:-none}"`,
      { mounts: [{ path: ws, writable: false }] },
    );
    expect(out(r)).toContain("A:ok");
    expect(out(r)).toContain("B:none");
    await rm(ws, { recursive: true, force: true });
    await rm(sibling, { recursive: true, force: true });
  });
});

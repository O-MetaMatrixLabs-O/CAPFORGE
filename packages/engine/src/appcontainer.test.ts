/** Platform-independent checks of the Windows AppContainer provider (the real Windows run is tests/sandbox/windows-escape.test.ts). */
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  APPCONTAINER_PROFILE_PREFIX,
  cscCandidates,
  findCsc,
  helperEnv,
  newProfileName,
  parseHelperStatus,
  planAppContainer,
  publishCompiledHelper,
  runInAppContainer,
  windowsCommandLine,
  windowsQuoteArg,
} from "./sandbox/appcontainer.ts";
import { executionProviderFor } from "./sandbox/provider.ts";
import {
  isOwnTempDir,
  leaseDir,
  leaseFileName,
  listLeases,
  parseLease,
  parseSweepOutput,
  readLeases,
  sameProcessAlive,
  serializeLease,
  writeFileAtomic,
} from "./sandbox/windows-leases.ts";

/** CommandLineToArgvW / MSVCRT (2008+) parsing, to check that quoting round-trips. */
function parseWindowsArgs(cmd: string): string[] {
  const args: string[] = [];
  let i = 0;
  while (i < cmd.length) {
    while (cmd[i] === " " || cmd[i] === "\t") i++;
    if (i >= cmd.length) break;
    let cur = "";
    let inQuotes = false;
    for (; i < cmd.length; i++) {
      const ch = cmd[i];
      if (ch === "\\") {
        let n = 0;
        while (cmd[i] === "\\") {
          n++;
          i++;
        }
        if (cmd[i] === '"') {
          cur += "\\".repeat(Math.floor(n / 2));
          if (n % 2 === 1) cur += '"';
          else inQuotes = !inQuotes;
        } else {
          cur += "\\".repeat(n);
          i--;
        }
        continue;
      }
      if (ch === '"') {
        if (inQuotes && cmd[i + 1] === '"') {
          cur += '"';
          i++;
        } else inQuotes = !inQuotes;
        continue;
      }
      if (!inQuotes && (ch === " " || ch === "\t")) break;
      cur += ch;
    }
    args.push(cur);
  }
  return args;
}

const req = (extra: Record<string, unknown> = {}) => ({
  executable: "C:\\Tools\\jq.exe",
  args: ["-c", ".a b"],
  limits: { timeoutMs: 5000, maxOutputBytes: 1024, maxMemoryBytes: 256 * 1024 * 1024, cpuSeconds: 2.5 },
  ...extra,
});
const ctx = {
  workdir: "C:\\Temp\\capforge-run-1",
  statusFile: "C:\\Temp\\ctl\\status.jsonl",
  profile: "CAPFORGE.Run.x",
};
const identity = (p: string) => p;

describe("Windows command-line quoting", () => {
  it.each([
    ["abc", "abc"],
    ["", '""'],
    ["a b", '"a b"'],
    ['a"b', '"a\\"b"'],
    ["C:\\dir with space\\", '"C:\\dir with space\\\\"'],
    ["a\\\\b", "a\\\\b"],
    ['x\\"y', '"x\\\\\\"y"'],
  ])("%j -> %j", (input, quoted) => {
    expect(windowsQuoteArg(input)).toBe(quoted);
  });

  it("round-trips awkward arguments through the CommandLineToArgvW rules", () => {
    const awkward = [
      "",
      " ",
      "a b",
      'q"uote',
      '"',
      '\\"',
      "trail\\",
      "trail space\\ ",
      "tab\tx",
      '.a | {b: "c"}',
      "C:\\x y\\",
    ];
    const line = windowsCommandLine("C:\\Program Files\\t\\t.exe", awkward);
    expect(parseWindowsArgs(line)).toEqual(["C:\\Program Files\\t\\t.exe", ...awkward]);
  });
});

describe("AppContainer plan", () => {
  it("grants read on the executable, the mounts' modes, and read/write only on the scratch directory", () => {
    const plan = planAppContainer(
      req({
        mounts: [
          { path: "C:\\ws\\ro", writable: false },
          { path: "C:\\ws\\rw", writable: true },
        ],
        extraReadOnly: ["C:\\data"],
      }),
      { ...ctx, realpath: identity },
    );
    expect(plan.grants).toEqual([
      { path: "C:\\Tools\\jq.exe", mode: "ro" },
      { path: "C:\\data", mode: "ro" },
      { path: "C:\\ws\\ro", mode: "ro" },
      { path: "C:\\ws\\rw", mode: "rw" },
      { path: ctx.workdir, mode: "rw" },
    ]);
    const a = plan.helperArgs;
    expect(a).not.toContain("--network");
    expect(a[a.indexOf("--max-processes") + 1]).toBe("32");
    expect(a[a.indexOf("--memory-bytes") + 1]).toBe(String(256 * 1024 * 1024));
    expect(a[a.indexOf("--cpu-seconds") + 1]).toBe("3");
    expect(a[a.indexOf("--timeout-ms") + 1]).toBe("5000");
    const b64 = a[a.indexOf("--cmdline-b64") + 1] ?? "";
    expect(parseWindowsArgs(Buffer.from(b64, "base64").toString("utf8"))).toEqual(["C:\\Tools\\jq.exe", "-c", ".a b"]);
    expect(plan.report).toMatchObject({ provider: "appcontainer", isolated: true, network: false, seccomp: false });
    expect(plan.report.mounts).toEqual([
      { path: "C:\\ws\\ro", mode: "ro" },
      { path: "C:\\ws\\rw", mode: "rw" },
    ]);
    expect(plan.report.note).toContain("ALL APPLICATION PACKAGES");
  });

  it("adds the network capability only when the request asks for it", () => {
    expect(planAppContainer(req({ network: true }), { ...ctx, realpath: identity }).helperArgs).toContain("--network");
    expect(planAppContainer(req({ network: true }), { ...ctx, realpath: identity }).report.network).toBe(true);
  });

  it("also grants the real path of a linked executable (e.g. a WinGet link)", () => {
    const plan = planAppContainer(req(), { ...ctx, realpath: () => "C:\\Real\\jq.exe" });
    expect(plan.grants.slice(0, 2)).toEqual([
      { path: "C:\\Tools\\jq.exe", mode: "ro" },
      { path: "C:\\Real\\jq.exe", mode: "ro" },
    ]);
  });

  it("refuses relative executables and .cmd/.bat files (they need a shell)", () => {
    expect(() => planAppContainer(req({ executable: "jq.exe" }), ctx)).toThrow(/absolute/);
    expect(() => planAppContainer(req({ executable: "C:\\t\\x.CMD" }), ctx)).toThrow(/shell/);
    expect(() => planAppContainer(req({ executable: "C:\\t\\x.bat" }), ctx)).toThrow(/shell/);
  });

  it("per-run profile names carry the prefix the helper insists on and fit its 64-character limit", () => {
    const a = newProfileName();
    expect(a.startsWith(APPCONTAINER_PROFILE_PREFIX)).toBe(true);
    expect(a.length).toBeLessThanOrEqual(64);
    expect(newProfileName()).not.toBe(a);
  });
});

describe("helper status file", () => {
  it("is started only after a 'started' record", () => {
    const s = parseHelperStatus(
      [
        '{"stage":"profile","sid":"S-1-15-2-1-2-3"}',
        '{"stage":"job","maxProcesses":32}',
        '{"stage":"started","pid":42,"network":false}',
        '{"stage":"finished","started":true,"exitCode":0,"timedOut":false,"cleanup":"done","cleanupErrors":""}',
      ].join("\r\n"),
    );
    expect(s).toMatchObject({ started: true, pid: 42, sid: "S-1-15-2-1-2-3", finished: true, cleanupDone: true });
  });

  it("an error before launch, an empty file or garbage never counts as started", () => {
    const err = parseHelperStatus(
      '{"stage":"profile","sid":"S-1-15-2-9"}\n{"stage":"error","at":"grant","message":"denied","win32":5}\n' +
        '{"stage":"finished","started":false,"exitCode":125,"timedOut":false,"cleanup":"partial","cleanupErrors":"x"}',
    );
    expect(err).toMatchObject({ started: false, finished: true, cleanupDone: false, cleanupErrors: "x" });
    expect(err.error).toEqual({ at: "grant", message: "denied", win32: 5 });
    expect(parseHelperStatus("").started).toBe(false);
    expect(parseHelperStatus('started\n{"stage":"start"}\n{not json').started).toBe(false);
  });

  it("reports a helper-enforced timeout", () => {
    expect(parseHelperStatus('{"stage":"started","pid":1}\n{"stage":"finished","timedOut":true}').timedOut).toBe(true);
  });
});

describe("helper environment", () => {
  it("is the minimal Windows environment plus LOCALAPPDATA, nothing else from the caller", () => {
    const env = helperEnv(
      "C:\\scratch",
      { LOCALAPPDATA: "C:\\Users\\u\\AppData\\Local", SECRET_TOKEN: "x" },
      "C:\\Users\\u",
    );
    expect(Object.keys(env).sort()).toEqual([
      "HOME",
      "LOCALAPPDATA",
      "PATH",
      "SystemRoot",
      "TEMP",
      "TMP",
      "USERPROFILE",
    ]);
    expect(env.LOCALAPPDATA).toBe("C:\\Users\\u\\AppData\\Local");
    expect(helperEnv("C:\\s", {}, "C:\\Users\\u").LOCALAPPDATA).toBe("C:\\Users\\u\\AppData\\Local");
  });
});

describe("provider selection and fail-closed behaviour", () => {
  it("Windows gets the AppContainer provider; Linux keeps bubblewrap; macOS keeps the refusing bwrap provider", () => {
    expect(executionProviderFor("required", "win32").id).toBe("appcontainer");
    expect(executionProviderFor("required", "linux").id).toBe("bwrap");
    expect(executionProviderFor("required", "darwin").id).toBe("bwrap");
    expect(executionProviderFor("off", "win32").id).toBe("process");
  });

  it("the Windows provider does not claim guarantees it does not have", () => {
    const g = executionProviderFor("required", "win32").guarantees;
    expect(g).toContain("no-network");
    for (const missing of ["fs-minimal", "fs-readonly", "pid-isolation", "seccomp"] as const) {
      expect(g).not.toContain(missing);
    }
  });

  it("finds csc.exe of .NET Framework 4.x on Windows only", () => {
    const candidates = cscCandidates("C:\\Windows");
    expect(candidates[0]).toBe("C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe");
    expect(findCsc("win32", { SystemRoot: "C:\\Windows" }, (p) => p === candidates[2])).toBe(candidates[2]);
    expect(findCsc("win32", { SystemRoot: "C:\\Windows" }, () => false)).toBeUndefined();
    expect(findCsc("linux", {}, () => true)).toBeUndefined();
  });

  it.skipIf(process.platform === "win32")(
    "off Windows the AppContainer provider refuses: SANDBOX_UNAVAILABLE",
    async () => {
      await expect(runInAppContainer(req())).rejects.toMatchObject({ code: "SANDBOX_UNAVAILABLE" });
    },
  );
});

describe("Windows sandbox leases (crash-leftover cleanup)", () => {
  const lease = {
    version: 1 as const,
    profileName: "CAPFORGE.Run.0123456789abcdef",
    grantedPaths: ["C:\\Tools\\jq.exe", "C:\\Users\\u\\AppData\\Local\\Temp\\capforge-run-abc"],
    scratchDir: "C:\\Users\\u\\AppData\\Local\\Temp\\capforge-run-abc",
    controlDir: "C:\\Users\\u\\AppData\\Local\\Temp\\capforge-ctl-def",
    ownerPid: 4242,
    ownerStart: "133800000000000000",
    createdAt: "2026-12-27T00:00:00.000Z",
  };

  it("round-trips a lease, including the helper identity added later and paths with quotes and backslashes", () => {
    expect(parseLease(serializeLease(lease))).toEqual(lease);
    const odd = {
      ...lease,
      grantedPaths: ['C:\\dir with space\\a"b\\c.exe', "\\\\server\\share\\x"],
      helperPid: 99,
      helperStart: "133800000000000001",
    };
    expect(parseLease(serializeLease(odd))).toEqual(odd);
  });

  it("rejects malformed leases instead of guessing", () => {
    const good = JSON.parse(serializeLease(lease)) as Record<string, unknown>;
    const bad: unknown[] = [
      "",
      "{not json",
      "[]",
      "null",
      { ...good, version: 2 },
      { ...good, profileName: "Other.Profile.0123456789abcdef" },
      { ...good, profileName: "CAPFORGE.Run.../../x" },
      { ...good, grantedPaths: "C:\\x" },
      { ...good, grantedPaths: ["relative\\x"] },
      { ...good, scratchDir: "relative" },
      { ...good, ownerPid: 0 },
      { ...good, ownerPid: "4242" },
      { ...good, ownerStart: "yesterday" },
      { ...good, helperPid: -1 },
    ];
    for (const b of bad)
      expect(parseLease(typeof b === "string" ? b : JSON.stringify(b)), JSON.stringify(b)).toBeUndefined();
    const { createdAt: _c, ...missing } = good;
    expect(parseLease(JSON.stringify(missing))).toBeUndefined();
  });

  it("treats a recorded process as alive unless it is gone or its creation time differs (pid reuse)", () => {
    expect(sameProcessAlive("100", undefined)).toBe(false); // no such process
    expect(sameProcessAlive("100", { start: "100" })).toBe(true);
    expect(sameProcessAlive("100", { start: "200" })).toBe(false); // pid reused by a newer process
    expect(sameProcessAlive("", { start: "200" })).toBe(true); // unknown: assume alive, never clean a live call
    expect(sameProcessAlive("100", null)).toBe(true);
    expect(sameProcessAlive("100", { start: "" })).toBe(true);
  });

  it("removes only CAPFORGE's own scratch and control directories", () => {
    expect(isOwnTempDir("C:\\Temp\\capforge-run-abc123", "capforge-run-")).toBe(true);
    expect(isOwnTempDir("C:\\Temp\\capforge-run-abc123\\", "capforge-run-")).toBe(true);
    expect(isOwnTempDir("C:\\Temp\\capforge-run-", "capforge-run-")).toBe(false);
    expect(isOwnTempDir("C:\\Temp\\other", "capforge-run-")).toBe(false);
    expect(isOwnTempDir("C:\\Temp\\capforge-ctl-x", "capforge-run-")).toBe(false);
  });

  it("writes atomically, lists leases, separates malformed ones and ignores a missing directory", async () => {
    const dir = await mkdtemp(join(tmpdir(), "capforge-leases-"));
    try {
      expect(await listLeases(join(dir, "missing"))).toEqual({ leases: [], temps: [] });
      await writeFileAtomic(join(dir, leaseFileName(lease.profileName)), serializeLease(lease));
      const other = "CAPFORGE.Run.fedcba9876543210";
      await writeFile(join(dir, leaseFileName(other)), "{ truncated");
      // A lease whose file name does not match its profile is not trusted.
      await writeFile(join(dir, "CAPFORGE.Run.0000000000000000.json"), serializeLease(lease));
      await writeFile(join(dir, ".CAPFORGE.Run.0123456789abcdef.json.abc.tmp"), "partial");
      await writeFile(join(dir, "notes.txt"), "x");
      const listing = await listLeases(dir);
      expect(listing.leases).toHaveLength(3);
      expect(listing.temps).toEqual([".CAPFORGE.Run.0123456789abcdef.json.abc.tmp"]);
      const read = await readLeases(dir);
      expect(read.valid.map((v) => v.lease.profileName)).toEqual([lease.profileName]);
      expect(read.malformed.sort()).toEqual(["CAPFORGE.Run.0000000000000000.json", leaseFileName(other)]);
      expect((await readdir(dir)).some((n) => n.endsWith(".tmp") && n !== listing.temps[0])).toBe(false);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("parses the helper's sweep report and ignores garbage lines", () => {
    const r = parseSweepOutput(
      [
        '{"lease":"cleaned","profile":"CAPFORGE.Run.a","detail":""}',
        '{"lease":"live","profile":"CAPFORGE.Run.b","detail":"owner process 1 is running"}',
        '{"lease":"malformed","profile":"x","detail":""}',
        '{"lease":"failed","profile":"CAPFORGE.Run.c","detail":"denied"}',
        "not json",
        "",
      ].join("\r\n"),
    );
    expect(r).toEqual({
      cleaned: ["CAPFORGE.Run.a"],
      live: ["CAPFORGE.Run.b"],
      malformed: ["x"],
      failed: [{ profile: "CAPFORGE.Run.c", error: "denied" }],
    });
  });

  it("keeps leases next to the helper cache", () => {
    expect(leaseDir({ CAPFORGE_HOME: "/srv/cf" }, "/home/u")).toBe(join("/srv/cf", "sandbox-leases"));
    expect(leaseDir({}, "/home/u")).toBe(join("/home/u", ".capforge", "sandbox-leases"));
  });
});

describe("helper cache publication", () => {
  it("never replaces a helper another process already published, and publishes when none exists", async () => {
    const dir = await mkdtemp(join(tmpdir(), "capforge-helper-"));
    try {
      const exe = join(dir, "capforge-winsandbox-x.exe");
      const a = join(dir, "a.exe");
      const b = join(dir, "b.exe");
      await writeFile(a, "build-a");
      await writeFile(b, "build-b");
      await publishCompiledHelper(a, exe);
      expect(await readFile(exe, "utf8")).toBe("build-a");
      // The concurrent loser must not overwrite the winner (which another process may be executing).
      await publishCompiledHelper(b, exe);
      expect(await readFile(exe, "utf8")).toBe("build-a");
      const results = await Promise.allSettled(
        Array.from({ length: 8 }, async (_, i) => {
          const t = join(dir, `c${i}.exe`);
          await writeFile(t, `build-c${i}`);
          await publishCompiledHelper(t, exe);
        }),
      );
      expect(results.every((r) => r.status === "fulfilled")).toBe(true);
      expect(await readFile(exe, "utf8")).toBe("build-a");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

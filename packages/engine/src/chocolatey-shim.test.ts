/** Platform-independent checks of Chocolatey shim resolution and adjacent-DLL discovery (ADR-0015). */
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { intakeLocalCli } from "./intake.ts";
import { buildPe, shimStrings } from "./pe-fixture.test-helper.ts";
import {
  executableForSandbox,
  readDotnetUserStrings,
  readShimLiterals,
  resolveChocolateyShim,
} from "./sandbox/chocolatey-shim.ts";
import { adjacentImportedDlls, readPeImportedDlls } from "./sandbox/pe-imports.ts";

const shim = (target: string, command = "") => buildPe({ clr: true, userStrings: shimStrings(target, command) });
const JQ_TARGET = "..\\\\lib\\jq\\tools\\jq.exe";

describe("ShimGen shim parsing", () => {
  it("reads the target path and the empty baked-in command from the #US heap", () => {
    const b = shim(JQ_TARGET);
    expect(readDotnetUserStrings(b)).toContain("shim");
    expect(readShimLiterals(b)).toEqual({ target: JQ_TARGET, command: "", isGui: false });
  });

  it("reads the same literals from the Mono (mcs) literal order", () => {
    const b = buildPe({ clr: true, userStrings: shimStrings(JQ_TARGET, "", "False", "mcs") });
    expect(readShimLiterals(b)).toEqual({ target: JQ_TARGET, command: "", isGui: false });
    const c = buildPe({ clr: true, userStrings: shimStrings(JQ_TARGET, "-Q", "False", "mcs") });
    expect(readShimLiterals(c)?.command).toBe("-Q");
  });

  it("reads a non-empty baked-in command", () => {
    expect(readShimLiterals(shim("..\\\\lib\\x\\tools\\x.exe", "-Q"))?.command).toBe("-Q");
  });

  it("does not mistake other files for shims", () => {
    expect(readShimLiterals(buildPe({ imports: ["KERNEL32.dll"] }))).toBeUndefined();
    expect(readShimLiterals(Buffer.from("#!/bin/sh\n"))).toBeUndefined();
    expect(readShimLiterals(Buffer.alloc(0))).toBeUndefined();
    // A .NET assembly that merely mentions shimgen is not a shim.
    expect(readShimLiterals(buildPe({ clr: true, userStrings: ["hello", "shimgen-noop"] }))).toBeUndefined();
    // Layout matches but the error message names a different path: refuse to guess.
    const bad = shimStrings("..\\\\lib\\a\\a.exe");
    bad[bad.indexOf(bad[4] === "False" ? (bad[5] as string) : "")] = "..\\lib\\b\\b.exe";
    expect(readShimLiterals(buildPe({ clr: true, userStrings: bad }))).toBeUndefined();
  });

  it("survives truncated images", () => {
    const b = shim(JQ_TARGET);
    for (const n of [2, 0x40, 0x80, 0x100, 0x200, 0x250, b.length - 10]) {
      expect(() => readShimLiterals(b.subarray(0, n))).not.toThrow();
    }
  });
});

describe("Chocolatey shim resolution on disk", () => {
  let root = "";
  let choco = "";
  const put = (rel: string, data: Buffer | string) => {
    const p = join(choco, rel);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, data, { mode: 0o755 });
    return p;
  };
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "capforge-choco-"));
    choco = join(root, "chocolatey");
    mkdirSync(join(choco, "bin"), { recursive: true });
    mkdirSync(join(choco, "lib"), { recursive: true });
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("resolves jq and sqlite3 shims to the real executables under lib", () => {
    const jqShim = put("bin/jq.exe", shim(JQ_TARGET));
    const jq = realpathSync.native(put("lib/jq/tools/jq.exe", "real jq"));
    const sqShim = put("bin/sqlite3.exe", shim("..\\\\lib\\SQLite\\tools\\sqlite3.exe"));
    const sq = realpathSync.native(put("lib/SQLite/tools/sqlite3.exe", "real sqlite3"));
    expect(resolveChocolateyShim(jqShim)).toEqual({ kind: "resolved", shim: jqShim, target: jq });
    expect(resolveChocolateyShim(sqShim)).toEqual({ kind: "resolved", shim: sqShim, target: sq });
    expect(executableForSandbox(jqShim)).toEqual({ executable: jq, shim: jqShim });
  });

  it("leaves ordinary executables, and shims outside a bin/lib layout, alone", () => {
    const real = put("lib/jq/tools/jq.exe", buildPe({ imports: ["KERNEL32.dll"] }));
    expect(resolveChocolateyShim(real)).toEqual({ kind: "not-shim" });
    const plain = put("bin/plain.exe", buildPe({ imports: ["KERNEL32.dll"] }));
    expect(resolveChocolateyShim(plain)).toEqual({ kind: "not-shim" });
    const elsewhere = join(root, "elsewhere");
    mkdirSync(elsewhere);
    const copy = join(elsewhere, "jq.exe");
    writeFileSync(copy, shim(JQ_TARGET));
    expect(resolveChocolateyShim(copy)).toEqual({ kind: "not-shim" });
    expect(executableForSandbox(copy)).toEqual({ executable: copy });
  });

  it("fails closed when the target is missing", () => {
    const s = put("bin/jq.exe", shim(JQ_TARGET));
    expect(resolveChocolateyShim(s)).toMatchObject({
      kind: "unresolvable",
      reason: expect.stringContaining("does not exist"),
    });
    expect(() => executableForSandbox(s)).toThrow(/cannot be resolved safely/);
  });

  it("fails closed when the target escapes the lib directory (..\\..\\ traversal)", () => {
    const s = put("bin/evil.exe", shim("..\\\\..\\\\outside.exe"));
    writeFileSync(join(root, "outside.exe"), "outside");
    expect(resolveChocolateyShim(s)).toMatchObject({
      kind: "unresolvable",
      reason: expect.stringContaining("outside the Chocolatey lib directory"),
    });
    expect(() => executableForSandbox(s)).toThrow(/SANDBOX_FAILED|cannot be resolved safely/);
  });

  it.skipIf(process.platform === "win32")("fails closed when a link inside lib points outside it", () => {
    const s = put("bin/link.exe", shim("..\\\\lib\\link\\tool.exe"));
    writeFileSync(join(root, "outside.exe"), "outside");
    mkdirSync(join(choco, "lib", "link"), { recursive: true });
    symlinkSync(join(root, "outside.exe"), join(choco, "lib", "link", "tool.exe"));
    expect(resolveChocolateyShim(s)).toMatchObject({
      kind: "unresolvable",
      reason: expect.stringContaining("outside the Chocolatey lib directory"),
    });
  });

  it("fails closed for a baked-in command, a non-executable target, and a target that is a directory", () => {
    const cmd = put("bin/cmdshim.exe", shim("..\\\\lib\\x\\tools\\x.exe", "-Q"));
    put("lib/x/tools/x.exe", "x");
    expect(resolveChocolateyShim(cmd)).toMatchObject({ kind: "unresolvable", reason: expect.stringContaining("-Q") });
    const bat = put("bin/bat.exe", shim("..\\\\lib\\y\\tools\\y.bat"));
    put("lib/y/tools/y.bat", "@echo");
    expect(resolveChocolateyShim(bat)).toMatchObject({
      kind: "unresolvable",
      reason: expect.stringContaining("not an .exe or .com"),
    });
    const dir = put("bin/dir.exe", shim("..\\\\lib\\z\\tools.exe"));
    mkdirSync(join(choco, "lib", "z", "tools.exe"), { recursive: true });
    expect(resolveChocolateyShim(dir)).toMatchObject({
      kind: "unresolvable",
      reason: expect.stringContaining("not a regular file"),
    });
  });

  it("intake pins the real executable (path), not the shim", async () => {
    const jqShim = put("bin/jq.exe", shim(JQ_TARGET));
    const jq = realpathSync.native(put("lib/jq/tools/jq.exe", "real jq"));
    const t = await intakeLocalCli({ kind: "local-cli", command: jqShim });
    expect(realpathSync.native(t.executablePath as string)).toBe(jq);
    const { createHash } = await import("node:crypto");
    expect(t.executableSha256).toBe(createHash("sha256").update("real jq").digest("hex"));
  });

  it("intake refuses a shim it cannot resolve safely", async () => {
    const s = put("bin/evil.exe", shim("..\\\\..\\\\outside.exe"));
    writeFileSync(join(root, "outside.exe"), "outside");
    await expect(intakeLocalCli({ kind: "local-cli", command: s })).rejects.toMatchObject({
      code: "INTAKE_SHIM_UNRESOLVED",
    });
  });
});

describe("PE imports and adjacent DLLs", () => {
  it("reads import and delay-load import names from PE32 and PE32+ images", () => {
    expect(readPeImportedDlls(buildPe({ imports: ["KERNEL32.dll", "sqlite3.dll"] }))).toEqual([
      "KERNEL32.dll",
      "sqlite3.dll",
    ]);
    expect(readPeImportedDlls(buildPe({ plus: true, imports: ["a.dll"], delayImports: ["b.dll"] }))).toEqual([
      "a.dll",
      "b.dll",
    ]);
    expect(readPeImportedDlls(Buffer.from("not a pe"))).toEqual([]);
  });

  it("returns only imported DLLs that sit next to the executable, transitively", () => {
    const dir = mkdtempSync(join(tmpdir(), "capforge-pe-"));
    try {
      const exe = join(dir, "tool.exe");
      writeFileSync(exe, buildPe({ imports: ["KERNEL32.dll", "one.dll", "..\\\\evil.dll", "missing.dll"] }));
      writeFileSync(join(dir, "one.dll"), buildPe({ imports: ["two.dll"] }));
      writeFileSync(join(dir, "two.dll"), buildPe({}));
      writeFileSync(join(dir, "unrelated.dll"), buildPe({}));
      writeFileSync(join(dir, "KERNEL32.dll"), buildPe({}));
      const got = adjacentImportedDlls(exe).map((p) => p.slice(dir.length + 1));
      // KERNEL32.dll is returned only because a copy sits next to the executable, where Windows looks first.
      expect(got.sort()).toEqual(["KERNEL32.dll", "one.dll", "two.dll"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("returns nothing when no imported DLL is next to the executable", () => {
    const dir = mkdtempSync(join(tmpdir(), "capforge-pe-"));
    try {
      const exe = join(dir, "tool.exe");
      writeFileSync(exe, buildPe({ imports: ["KERNEL32.dll"] }));
      expect(adjacentImportedDlls(exe)).toEqual([]);
      expect(adjacentImportedDlls(join(dir, "missing.exe"))).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

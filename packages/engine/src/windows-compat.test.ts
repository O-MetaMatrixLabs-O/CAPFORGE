/** Platform-independent checks of the Windows-aware code paths (the real Windows run is the CI windows-latest job). */
import { chmod, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resolveExecutable } from "./intake.ts";
import { processEnv } from "./sandbox.ts";
import { resolveWorkspaceFile } from "./workspace-path.ts";

async function dirWith(files: string[]): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "capforge-win-"));
  for (const f of files) {
    await writeFile(join(dir, f), "x");
    await chmod(join(dir, f), 0o755);
  }
  return dir;
}

describe("executable lookup (Windows rules, simulated)", () => {
  it("finds tool.exe for `tool`, accepts an explicit .exe, and ignores .cmd/.bat (they would need a shell)", async () => {
    const dir = await dirWith(["tool.exe", "only-cmd.cmd", "only-bat.bat"]);
    expect(await resolveExecutable("tool", dir, "win32")).toContain("tool.exe");
    expect(await resolveExecutable("tool.exe", dir, "win32")).toContain("tool.exe");
    await expect(resolveExecutable("only-cmd", dir, "win32")).rejects.toMatchObject({ code: "INTAKE_NOT_FOUND" });
    await expect(resolveExecutable("only-bat", dir, "win32")).rejects.toMatchObject({ code: "INTAKE_NOT_FOUND" });
  });

  it("on POSIX the bare name is used as is (no extension guessing)", async () => {
    const dir = await dirWith(["tool"]);
    expect(await resolveExecutable("tool", dir, "linux")).toContain("tool");
    await expect(resolveExecutable("tool.exe", dir, "linux")).rejects.toMatchObject({ code: "INTAKE_NOT_FOUND" });
  });

  it("rejects relative paths with either separator", async () => {
    await expect(resolveExecutable("bin/tool")).rejects.toMatchObject({ code: "INTAKE_RELATIVE_PATH" });
    await expect(resolveExecutable("bin\\tool")).rejects.toMatchObject({ code: "INTAKE_RELATIVE_PATH" });
  });
});

describe("minimal environment for the unsandboxed provider", () => {
  it("POSIX: a fixed PATH, HOME/TMPDIR in the scratch directory", () => {
    expect(processEnv("/scratch", "linux")).toEqual({
      PATH: "/usr/local/bin:/usr/bin:/bin",
      HOME: "/scratch",
      LANG: "C.UTF-8",
      LC_ALL: "C.UTF-8",
      TMPDIR: "/scratch",
    });
  });

  it("Windows: SystemRoot for system DLLs, TEMP/TMP in the scratch directory, nothing from the caller's environment", () => {
    process.env.CAPFORGE_SECRET_PROBE = "leak";
    try {
      const env = processEnv("C:\\scratch", "win32");
      expect(env.SystemRoot).toBeTruthy();
      expect(env.TEMP).toBe("C:\\scratch");
      expect(env.TMP).toBe("C:\\scratch");
      expect(Object.keys(env).sort()).toEqual(["HOME", "PATH", "SystemRoot", "TEMP", "TMP", "USERPROFILE"]);
      expect(JSON.stringify(env)).not.toContain("leak");
    } finally {
      delete process.env.CAPFORGE_SECRET_PROBE;
    }
  });
});

describe("workspace file names are portable", () => {
  it.each(["con", "NUL.db", "aux.txt", "COM1", "lpt9.db", "data.", "x/prn"])(
    "rejects %s (Windows device or trailing-dot name)",
    async (name) => {
      const ws = await mkdtemp(join(tmpdir(), "capforge-ws-"));
      expect(() => resolveWorkspaceFile(ws, name, { mustExist: false })).toThrow(/safe segments/);
    },
  );

  it("still accepts ordinary names", async () => {
    const ws = await mkdtemp(join(tmpdir(), "capforge-ws-"));
    await writeFile(join(ws, "console.db"), "x");
    expect(resolveWorkspaceFile(ws, "console.db")).toContain("console.db");
    expect(() => resolveWorkspaceFile(ws, "new-file.db", { mustExist: false })).not.toThrow();
  });
});

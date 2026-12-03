import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { Command } from "./commands/types.ts";
import { CliError, EXIT, exitCodeFor } from "./errors.ts";
import { COMMANDS, main, topHelp, version } from "./main.ts";
import { capture } from "./test-helpers.ts";

const BIN = resolve(import.meta.dirname, "bin", "capforge.ts");
const MCP_BIN = resolve(import.meta.dirname, "../../../packages/bridge-mcp/src/bin/capforge-mcp.ts");

describe("help", () => {
  it("lists every command with a summary, the global options and the exit codes", async () => {
    const c = capture();
    expect(await main(["--help"], c.ctx)).toBe(EXIT.OK);
    for (const cmd of COMMANDS) expect(c.out()).toContain(`${cmd.name}`);
    expect(c.out()).toContain("--debug");
    expect(c.out()).toContain("Exit codes:");
    expect(topHelp()).toBe(c.out());
  });

  it("has real help for every command (usage, options text, exit codes) via --help and via `help <cmd>`", async () => {
    expect(COMMANDS.map((c) => c.name).sort()).toEqual([
      "demo",
      "doctor",
      "forge",
      "inspect",
      "list",
      "mcp-config",
      "serve",
    ]);
    for (const cmd of COMMANDS) {
      const viaFlag = capture();
      expect(await main([cmd.name, "--help"], viaFlag.ctx)).toBe(EXIT.OK);
      expect(viaFlag.out(), cmd.name).toContain(`Usage: ${cmd.usage}`);
      expect(viaFlag.out(), cmd.name).toContain("Exit");
      expect(cmd.help.length, cmd.name).toBeGreaterThan(100);
      const viaHelp = capture();
      expect(await main(["help", cmd.name], viaHelp.ctx)).toBe(EXIT.OK);
      expect(viaHelp.out()).toBe(viaFlag.out());
    }
  });

  it("prints the version", async () => {
    const c = capture();
    expect(await main(["--version"], c.ctx)).toBe(EXIT.OK);
    expect(c.out().trim()).toBe(version());
  });
});

describe("errors and exit codes", () => {
  it("no command prints help and exits 2; unknown commands exit 2 with a hint and no stack trace", async () => {
    const none = capture();
    expect(await main([], none.ctx)).toBe(EXIT.USAGE);
    expect(none.out()).toContain("Usage: capforge");
    const bad = capture();
    expect(await main(["forg"], bad.ctx)).toBe(EXIT.USAGE);
    expect(bad.err()).toContain("capforge: USAGE: unknown command 'forg' (did you mean: forge?)");
    expect(bad.err()).not.toMatch(/\n\s+at /);
  });

  it("maps documented error codes to documented exit codes", () => {
    expect(exitCodeFor("USAGE")).toBe(2);
    for (const code of [
      "NODE_TOO_OLD",
      "TARGET_NOT_INSTALLED",
      "SANDBOX_UNAVAILABLE",
      "SANDBOX_FAILED",
      "DOCTOR_FAILED",
      "INTAKE_NOT_FOUND",
      "AUDIT_UNWRITABLE",
      "STATE_UNWRITABLE",
    ]) {
      expect(exitCodeFor(code), code).toBe(3);
    }
    for (const code of ["PACKAGE_NOT_FOUND", "REGISTRY_NOT_FOUND", "TARGET_UNSUPPORTED"])
      expect(exitCodeFor(code), code).toBe(4);
    for (const code of ["VALIDATION_FAILED", "PACKAGE_INTEGRITY", "DEMO_FAILED"])
      expect(exitCodeFor(code), code).toBe(5);
    expect(exitCodeFor("SOMETHING_UNEXPECTED")).toBe(1);
  });

  it("unexpected errors are one line without a stack by default and show it with --debug", async () => {
    const boom: Command = {
      name: "boom",
      summary: "x",
      usage: "capforge boom",
      help: "x",
      run: async () => {
        throw new Error("kaboom");
      },
    };
    const plain = capture();
    expect(await main(["boom"], plain.ctx, [boom])).toBe(EXIT.INTERNAL);
    expect(plain.err()).toContain("capforge: INTERNAL: kaboom");
    expect(plain.err()).toContain("--debug");
    expect(plain.err()).not.toMatch(/\n\s+at /);
    const dbg = capture();
    expect(await main(["boom", "--debug"], dbg.ctx, [boom])).toBe(EXIT.INTERNAL);
    expect(dbg.err()).toMatch(/\n\s+at /);
  });

  it("CliError hints are printed under the message", async () => {
    const c: Command = {
      name: "c",
      summary: "x",
      usage: "capforge c",
      help: "x",
      run: async () => {
        throw new CliError("PACKAGE_NOT_FOUND", "nope", ["try this"]);
      },
    };
    const cap = capture();
    expect(await main(["c"], cap.ctx, [c])).toBe(EXIT.NOT_FOUND);
    expect(cap.err()).toBe("capforge: PACKAGE_NOT_FOUND: nope\n  try this\n");
  });

  it("bad flags are usage errors (exit 2) that point at the command's help", async () => {
    const c = capture();
    expect(await main(["list", "--bogus"], c.ctx)).toBe(EXIT.USAGE);
    expect(c.err()).toContain("capforge: USAGE: Unknown option '--bogus'");
    expect(c.err()).toContain("capforge list --help");
  });
});

describe("the real executable", () => {
  const run = (args: string[]) =>
    spawnSync(process.execPath, [BIN, ...args], { encoding: "utf8", env: { ...process.env, CAPFORGE_HOME: "" } });

  it("--help exits 0 and prints the command list", () => {
    const r = run(["--help"]);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("mcp-config");
  });

  it("an unknown command exits 2 with one line and no stack trace", () => {
    const r = run(["nonsense"]);
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("capforge: USAGE: unknown command 'nonsense'");
    expect(r.stderr).not.toMatch(/\n\s+at /);
  });

  it("capforge-mcp without --package fails with one line and exit 2, not a stack trace", () => {
    const r = spawnSync(process.execPath, [MCP_BIN], { encoding: "utf8" });
    expect(r.status).toBe(2);
    expect(r.stderr.trim()).toBe("capforge-mcp: USAGE: --package <dir> is required (see 'capforge-mcp --help')");
  });

  it("capforge-mcp with an unknown flag, a missing package or a bad --allow gives one clear line", () => {
    const flag = spawnSync(process.execPath, [MCP_BIN, "--nope"], { encoding: "utf8" });
    expect(flag.status).toBe(2);
    expect(flag.stderr).toMatch(/^capforge-mcp: USAGE: Unknown option '--nope'/);
    const missing = spawnSync(
      process.execPath,
      [MCP_BIN, "--package", resolve(import.meta.dirname, "does-not-exist")],
      { encoding: "utf8" },
    );
    expect(missing.status).toBe(1);
    expect(missing.stderr).toMatch(/^capforge-mcp: PACKAGE_NOT_FOUND: no capability package at /);
    expect(missing.stderr).not.toMatch(/\n\s+at /);
    const allow = spawnSync(process.execPath, [MCP_BIN, "--package", ".", "--allow", "bogus"], { encoding: "utf8" });
    expect(allow.status).toBe(2);
    expect(allow.stderr).toContain("--allow must be a comma separated list of:");
  });
});

import { existsSync } from "node:fs";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { prepareDemoDir } from "./commands/demo.ts";
import { buildMcpConfig, configFileHint } from "./commands/mcp-config.ts";
import { serveArgs } from "./commands/serve.ts";
import { EXIT } from "./errors.ts";
import { installHint, sandboxUnavailableAdvice, userNamespaceGuidance } from "./guidance.ts";
import { main } from "./main.ts";
import { checkNode, compareSemver, preflightSandbox } from "./preflight.ts";
import { capture, tmpHome } from "./test-helpers.ts";

const saved = { PATH: process.env.PATH, BWRAP: process.env.CAPFORGE_BWRAP, SANDBOX: process.env.CAPFORGE_SANDBOX };
afterEach(() => {
  process.env.PATH = saved.PATH;
  for (const [k, v] of [
    ["CAPFORGE_BWRAP", saved.BWRAP],
    ["CAPFORGE_SANDBOX", saved.SANDBOX],
  ] as const) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

describe("preflight", () => {
  it("compares versions and refuses an old Node with an actionable message", () => {
    expect(compareSemver("22.18.0", "22.18.0")).toBe(0);
    expect(compareSemver("22.9.0", "22.18.0")).toBe(-1);
    expect(compareSemver("24.1.0", "22.18.0")).toBe(1);
    expect(() => checkNode("20.11.0")).toThrow(/Node.js 20.11.0 is too old/);
    expect(() => checkNode("22.18.0")).not.toThrow();
  });

  it("on macOS (and on 'Windows' simulated elsewhere) the sandbox is refused up front with --no-sandbox advice", async () => {
    // On a real Windows machine the AppContainer sandbox starts; that path is covered by tests/sandbox/windows-escape.test.ts.
    const platforms = process.platform === "win32" ? (["darwin"] as const) : (["win32", "darwin"] as const);
    for (const platform of platforms) {
      const c = capture({ platform });
      const err = await preflightSandbox(c.ctx, "required").catch((e) => e);
      expect(err).toMatchObject({ code: "SANDBOX_UNAVAILABLE" });
      expect(err.message).toContain(platform);
      expect(err.hints.join("\n")).toContain("--no-sandbox");
    }
  });

  it("with the sandbox off it only prints a reminder", async () => {
    const c = capture({ platform: "win32" });
    await preflightSandbox(c.ctx, "off");
    expect(c.err()).toContain("sandbox OFF");
  });

  it.skipIf(process.platform !== "linux")("a missing bubblewrap on Linux says how to install it", async () => {
    process.env.CAPFORGE_BWRAP = "/nonexistent/bwrap";
    const err = await preflightSandbox(capture().ctx, "required").catch((e) => e);
    expect(err).toMatchObject({ code: "SANDBOX_UNAVAILABLE" });
    expect(err.hints.join("\n")).toContain("apt install bubblewrap");
  });
});

describe("guidance", () => {
  it("explains the Ubuntu AppArmor user-namespace restriction with the sysctl and the narrower alternative", () => {
    const read = (p: string) => (p.endsWith("apparmor_restrict_unprivileged_userns") ? "1" : undefined);
    const text = userNamespaceGuidance(read).join("\n");
    expect(text).toContain("sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0");
    expect(text).toContain("AppArmor profile");
  });

  it("explains Debian's unprivileged_userns_clone and max_user_namespaces, and falls back to container advice", () => {
    expect(
      userNamespaceGuidance((p) => (p.endsWith("unprivileged_userns_clone") ? "0" : undefined)).join("\n"),
    ).toContain("kernel.unprivileged_userns_clone=1");
    expect(userNamespaceGuidance((p) => (p.endsWith("max_user_namespaces") ? "0" : undefined)).join("\n")).toContain(
      "user.max_user_namespaces",
    );
    expect(userNamespaceGuidance(() => undefined).join("\n")).toContain("container");
  });

  it("gives per-platform install hints and sandbox advice", () => {
    expect(installHint("jq", "win32")).toContain("winget");
    expect(installHint("jq", "darwin")).toContain("brew");
    expect(installHint("sqlite3", "linux")).toContain("apt");
    expect(installHint("unknown-tool", "linux")).toContain("PATH");
    expect(sandboxUnavailableAdvice("win32", true).join("\n")).toContain("--no-sandbox");
    expect(sandboxUnavailableAdvice("win32", true).join("\n")).toContain("Windows");
    expect(sandboxUnavailableAdvice("linux", true).join("\n")).toContain("apt install bubblewrap");
  });
});

describe("doctor", () => {
  it("reports JSON checks and exits 0 on a healthy machine", async () => {
    const home = await tmpHome();
    const c = capture();
    const code = await main(["doctor", "--json", "--home", home], c.ctx);
    const body = JSON.parse(c.out());
    expect(body.platform).toBe(process.platform);
    expect(body.checks.map((x: { id: string }) => x.id)).toEqual(
      expect.arrayContaining(["node", "state", "sandbox", "target:jq", "target:sqlite3"]),
    );
    expect(body.checks.find((x: { id: string }) => x.id === "node").level).toBe("ok");
    expect(code === EXIT.OK ? body.ok : !body.ok).toBe(true);
  });

  it("on macOS the missing sandbox is a warning that explains --no-sandbox (exit 0), and --strict makes it fail (exit 3)", async () => {
    delete process.env.CAPFORGE_SANDBOX;
    const home = await tmpHome();
    const c = capture({ platform: "darwin" });
    delete c.ctx.env.CAPFORGE_SANDBOX;
    const code = await main(["doctor", "--home", home], c.ctx);
    expect(c.out()).toMatch(/\[warn\] sandbox unavailable on darwin/);
    expect(c.out()).toContain("--no-sandbox");
    expect(code).toBe(EXIT.OK);
    const strict = capture({ platform: "darwin" });
    delete strict.ctx.env.CAPFORGE_SANDBOX;
    expect(await main(["doctor", "--strict", "--home", home], strict.ctx)).toBe(EXIT.ENVIRONMENT);
  });

  it.skipIf(process.platform === "win32")(
    "'Windows' simulated off Windows: the AppContainer self-test cannot run, so the sandbox check fails (exit 3)",
    async () => {
      delete process.env.CAPFORGE_SANDBOX;
      const home = await tmpHome();
      const c = capture({ platform: "win32" });
      delete c.ctx.env.CAPFORGE_SANDBOX;
      expect(await main(["doctor", "--home", home], c.ctx)).toBe(EXIT.ENVIRONMENT);
      expect(c.out()).toMatch(/\[FAIL\] sandbox unavailable on win32/);
      expect(c.out()).toContain("--no-sandbox");
    },
  );

  it.skipIf(process.platform !== "win32")("on Windows the AppContainer self-test passes", async () => {
    delete process.env.CAPFORGE_SANDBOX;
    const home = await tmpHome();
    const c = capture({ platform: "win32" });
    delete c.ctx.env.CAPFORGE_SANDBOX;
    await main(["doctor", "--home", home], c.ctx);
    expect(c.out()).toContain("sandbox self-test passed: AppContainer + Job Object");
  });

  it("with the sandbox switched off it warns loudly", async () => {
    const home = await tmpHome();
    const c = capture({ platform: "darwin" });
    c.ctx.env.CAPFORGE_SANDBOX = "off";
    process.env.CAPFORGE_SANDBOX = "off";
    await main(["doctor", "--home", home], c.ctx);
    expect(c.out()).toContain("sandbox is switched OFF");
  });

  it.skipIf(process.platform !== "linux")(
    "a missing bubblewrap fails the check with install advice (exit 3)",
    async () => {
      delete process.env.CAPFORGE_SANDBOX;
      process.env.CAPFORGE_BWRAP = "/nonexistent/bwrap";
      const home = await tmpHome();
      const c = capture();
      delete c.ctx.env.CAPFORGE_SANDBOX;
      const code = await main(["doctor", "--home", home], c.ctx);
      expect(code).toBe(EXIT.ENVIRONMENT);
      expect(c.out()).toContain("[FAIL] bubblewrap (bwrap) not found");
      expect(c.out()).toContain("sudo apt install bubblewrap");
    },
  );

  it("a missing target gets a platform-specific install hint (warning only)", async () => {
    process.env.PATH = "";
    process.env.CAPFORGE_SANDBOX = "off";
    const home = await tmpHome();
    const c = capture({ platform: "win32" });
    c.ctx.env.CAPFORGE_SANDBOX = "off";
    const code = await main(["doctor", "--home", home], c.ctx);
    expect(c.out()).toContain("[warn] jq not found on PATH");
    expect(c.out()).toContain("winget install jqlang.jq");
    expect(code).toBe(EXIT.OK);
  });
});

describe("forge", () => {
  it("refuses unsupported targets with exit 4 and the supported list", async () => {
    const c = capture();
    expect(await main(["forge", "git", "--home", await tmpHome()], c.ctx)).toBe(EXIT.NOT_FOUND);
    expect(c.err()).toContain("TARGET_UNSUPPORTED: 'git' is not a supported target. Supported: jq, sqlite3.");
  });

  it("needs exactly one target, and --list names the supported ones", async () => {
    const none = capture();
    expect(await main(["forge"], none.ctx)).toBe(EXIT.USAGE);
    const list = capture();
    expect(await main(["forge", "--list"], list.ctx)).toBe(EXIT.OK);
    expect(list.out().trim().split("\n")).toEqual(["jq", "sqlite3"]);
  });

  it("a target missing from PATH is exit 3 with an install hint", async () => {
    process.env.PATH = "";
    const c = capture({ platform: "darwin" });
    c.ctx.env.CAPFORGE_SANDBOX = "off";
    process.env.CAPFORGE_SANDBOX = "off";
    expect(await main(["forge", "jq", "--home", await tmpHome()], c.ctx)).toBe(EXIT.ENVIRONMENT);
    expect(c.err()).toContain("TARGET_NOT_INSTALLED: jq was not found on your PATH.");
    expect(c.err()).toContain("brew install jq");
  });

  it("on macOS without --no-sandbox it stops at the preflight with exit 3", async () => {
    delete process.env.CAPFORGE_SANDBOX;
    const c = capture({ platform: "darwin" });
    delete c.ctx.env.CAPFORGE_SANDBOX;
    expect(await main(["forge", "jq", "--home", await tmpHome()], c.ctx)).toBe(EXIT.ENVIRONMENT);
    expect(c.err()).toContain("SANDBOX_UNAVAILABLE");
    expect(c.err()).toContain("--no-sandbox");
  });
});

describe("serve, list, inspect, mcp-config argument handling", () => {
  it("serve and inspect and mcp-config need a package; unknown packages exit 4 and list what exists", async () => {
    const home = await tmpHome();
    for (const cmd of ["serve", "inspect", "mcp-config"]) {
      const c = capture();
      expect(await main([cmd], c.ctx), cmd).toBe(EXIT.USAGE);
      const missing = capture();
      expect(await main([cmd, "nope", "--home", home], missing.ctx), cmd).toBe(EXIT.NOT_FOUND);
      expect(missing.err()).toContain("PACKAGE_NOT_FOUND");
      expect(missing.err()).toContain("capforge forge jq");
    }
  });

  it("a directory that is not a package is PACKAGE_NOT_FOUND", async () => {
    const dir = await mkdtemp(join(tmpdir(), "capforge-not-a-package-"));
    const c = capture();
    expect(await main(["inspect", dir], c.ctx)).toBe(EXIT.NOT_FOUND);
    expect(c.err()).toContain("manifest.yaml");
  });

  it("list on an empty registry is a friendly message, and --json is an empty array", async () => {
    const home = await tmpHome();
    const human = capture();
    expect(await main(["list", "--home", home], human.ctx)).toBe(EXIT.OK);
    expect(human.out()).toContain("No packages installed");
    const json = capture();
    await main(["list", "--json", "--home", home], json.ctx);
    expect(JSON.parse(json.out())).toEqual([]);
  });

  it("mcp-config rejects an unknown --format with exit 2", async () => {
    const c = capture();
    expect(await main(["mcp-config", "x", "--format", "emacs"], c.ctx)).toBe(EXIT.USAGE);
    expect(c.err()).toContain("--format must be one of: claude-desktop, cursor, vscode");
  });

  it("serveArgs defaults the audit log and artifacts under the home and passes flags through", () => {
    const args = serveArgs({ grant: "a,b", allow: "read,write", "no-sandbox": true }, "/p", undefined, "/h");
    expect(args).toEqual([
      "--package",
      "/p",
      "--grant",
      "a,b",
      "--allow",
      "read,write",
      "--audit",
      join("/h", "audit", "mcp.jsonl"),
      "--artifacts",
      join("/h", "artifacts"),
      "--no-sandbox",
    ]);
  });
});

describe("mcp-config builder", () => {
  const win = {
    serverName: "capforge-jq",
    nodePath: "C:\\Program Files\\nodejs\\node.exe",
    cliPath: "C:\\Users\\Ada Lovelace\\src\\CAPFORGE\\apps\\cli\\src\\bin\\capforge.ts",
    packageDir: "C:\\Users\\Ada Lovelace\\.capforge\\cli\\registry\\packages\\jq-capabilities\\0.1.0",
    home: "C:\\Users\\Ada Lovelace\\.capforge\\cli",
  };

  it("keeps Windows paths with spaces and backslashes intact through JSON (no shell, separate arguments)", () => {
    const text = JSON.stringify(buildMcpConfig({ ...win, format: "claude-desktop", noSandbox: true }), null, 2);
    expect(text).toContain("C:\\\\Program Files\\\\nodejs\\\\node.exe"); // doubled backslashes in the file
    const parsed = JSON.parse(text);
    const server = parsed.mcpServers["capforge-jq"];
    expect(server.command).toBe(win.nodePath);
    expect(server.args).toEqual([win.cliPath, "serve", win.packageDir, "--home", win.home, "--no-sandbox"]);
    expect(server.args.every((a: string) => !a.startsWith('"'))).toBe(true); // nothing pre-quoted
  });

  it("cursor uses the same shape; vscode uses `servers` with type stdio", () => {
    expect(buildMcpConfig({ ...win, format: "cursor" })).toEqual(buildMcpConfig({ ...win, format: "claude-desktop" }));
    const vs = buildMcpConfig({ ...win, format: "vscode" }) as { servers: Record<string, { type: string }> };
    expect(vs.servers["capforge-jq"]?.type).toBe("stdio");
  });

  it("passes grant/allow/approve/workspace through and never adds --no-sandbox unless asked", () => {
    const cfg = buildMcpConfig({
      ...win,
      format: "cursor",
      grant: "a",
      allow: "read,write",
      approve: "b",
      workspace: "/w",
    }) as {
      mcpServers: Record<string, { args: string[] }>;
    };
    const args = cfg.mcpServers["capforge-jq"]?.args ?? [];
    expect(args).toEqual(
      expect.arrayContaining(["--grant", "a", "--allow", "read,write", "--approve", "b", "--workspace", "/w"]),
    );
    expect(args).not.toContain("--no-sandbox");
  });

  it("names the config file for each client and platform", () => {
    expect(configFileHint("claude-desktop", "win32")).toContain("%APPDATA%\\Claude\\claude_desktop_config.json");
    expect(configFileHint("claude-desktop", "darwin")).toContain("Library/Application Support/Claude");
    expect(configFileHint("cursor", "linux")).toContain(".cursor/mcp.json");
    expect(configFileHint("vscode", "win32")).toContain(".vscode/mcp.json");
  });
});

describe("demo directory safety", () => {
  it("recreates a previous demo directory but refuses to delete anything else", async () => {
    const dir = join(await mkdtemp(join(tmpdir(), "capforge-demo-dir-")), "demo");
    await prepareDemoDir(dir); // new
    await writeFile(join(dir, "leftover"), "x");
    await prepareDemoDir(dir); // previous demo: wiped
    expect(existsSync(join(dir, "leftover"))).toBe(false);
    const foreign = await mkdtemp(join(tmpdir(), "capforge-foreign-"));
    await mkdir(join(foreign, "precious"));
    await expect(prepareDemoDir(foreign)).rejects.toMatchObject({ code: "USAGE" });
    expect(existsSync(join(foreign, "precious"))).toBe(true);
  });
});

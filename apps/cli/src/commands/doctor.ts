import { execFile } from "node:child_process";
import { accessSync, constants, mkdirSync } from "node:fs";
import { release } from "node:os";
import { parseArgs } from "node:util";
import {
  defaultExecutionProvider,
  findBwrap,
  findPrlimit,
  intakeLocalCli,
  leaseDir,
  listLeases,
  probeSandbox,
  readLeases,
  sandboxModeFromEnv,
  sweepWindowsSandboxLeases,
} from "@capforge/engine";
import { ADAPTERS, resolveHome } from "../env.ts";
import { CliError } from "../errors.ts";
import { installHint, sandboxUnavailableAdvice } from "../guidance.ts";
import { type CliContext, paint } from "../io.ts";
import { checkNode, MIN_NODE } from "../preflight.ts";
import type { Command } from "./types.ts";

export type CheckLevel = "ok" | "warn" | "fail";
export interface Check {
  id: string;
  level: CheckLevel;
  message: string;
  /** Extra lines (how to fix it). */
  details?: string[];
}

function run(file: string, args: string[], platform: NodeJS.Platform): Promise<string | undefined> {
  return new Promise((resolve) => {
    // Fixed command names only. `pnpm` is a .cmd shim on Windows, which cannot be started without a shell.
    execFile(file, args, { timeout: 10_000, shell: platform === "win32", windowsHide: true }, (err, stdout) =>
      resolve(err ? undefined : String(stdout).trim()),
    );
  });
}

export async function collectChecks(ctx: CliContext, home: string): Promise<Check[]> {
  const checks: Check[] = [];
  const add = (c: Check) => void checks.push(c);

  // Node
  try {
    checkNode();
    add({ id: "node", level: "ok", message: `Node.js ${process.versions.node} (needs >= ${MIN_NODE})` });
  } catch (e) {
    add({ id: "node", level: "fail", message: (e as Error).message, details: (e as CliError).hints });
  }

  // pnpm (development only)
  const pnpm = await run("pnpm", ["--version"], ctx.platform);
  add(
    pnpm
      ? { id: "pnpm", level: "ok", message: `pnpm ${pnpm}` }
      : {
          id: "pnpm",
          level: "warn",
          message:
            "pnpm not found (only needed for `pnpm install`, `pnpm test` and the pnpm scripts in a source checkout)",
          details: ["Install: corepack enable   (or https://pnpm.io/installation)"],
        },
  );

  // state directory
  try {
    mkdirSync(home, { recursive: true });
    accessSync(home, constants.W_OK);
    add({ id: "state", level: "ok", message: `state directory ${home} is writable` });
  } catch {
    add({
      id: "state",
      level: "fail",
      message: `state directory ${home} is not writable`,
      details: ["Set CAPFORGE_HOME to a directory you can write to, or pass --home <dir>."],
    });
  }

  // sandbox
  const mode = sandboxModeFromEnv(ctx.env);
  const sandboxOk = await checkSandbox(ctx, mode, add);

  // leftovers of crashed Windows sandbox calls
  if (ctx.platform === "win32") await checkWindowsLeases(add);

  // targets
  for (const [name, profile] of Object.entries(ADAPTERS)) {
    try {
      const t = await intakeLocalCli({ kind: "local-cli", command: profile.target.command });
      let version = "";
      let failedInSandbox = "";
      if (sandboxOk || mode === "off") {
        try {
          const r = await defaultExecutionProvider()
            .run({
              executable: t.executablePath as string,
              args: profile.probes.version.args,
              limits: { timeoutMs: 5000, maxOutputBytes: 4096 },
            })
            .catch(() => undefined);
          version = r?.stdout.trim().split(/\r?\n/)[0] ?? "";
          if (r && r.exitCode !== 0 && mode !== "off") {
            failedInSandbox = (r.stdout + r.stderr).trim().split(/\r?\n/)[0] ?? `exit ${r.exitCode}`;
          }
        } catch {
          /* version is informational */
        }
      }
      if (failedInSandbox) {
        add({
          id: `target:${name}`,
          level: "warn",
          message: `${name} found at ${t.executablePath}, but it did not run inside the sandbox: ${failedInSandbox.slice(0, 120)}`,
          details:
            ctx.platform === "win32"
              ? [
                  "Chocolatey shims are resolved to the real program automatically, unless the shim cannot be resolved",
                  "safely (see the error above). Otherwise the sandbox may be unable to read the program or a DLL next to",
                  "it, for example as a standard user without rights to change its ACL. Run the program by hand to see",
                  "why. See docs/adr/0015-windows-sandbox-appcontainer.md.",
                ]
              : ["Run it by hand to see why, then run capforge doctor again."],
        });
        continue;
      }
      add({
        id: `target:${name}`,
        level: "ok",
        message: `${name} found at ${t.executablePath}${version ? ` (${version.slice(0, 60)})` : ""}`,
      });
    } catch {
      add({
        id: `target:${name}`,
        level: "warn",
        message: `${name} not found on PATH (needed for \`capforge forge ${name}\` and the demo)`,
        details: [`Install: ${installHint(profile.target.command, ctx.platform)}`],
      });
    }
  }
  return checks;
}

async function checkSandbox(ctx: CliContext, mode: "required" | "off", add: (c: Check) => void): Promise<boolean> {
  if (mode === "off") {
    add({
      id: "sandbox",
      level: "warn",
      message: "sandbox is switched OFF (CAPFORGE_SANDBOX=off): targets would run unisolated",
      details: [
        "Remove CAPFORGE_SANDBOX (or --no-sandbox) unless you are developing. Every audit record says isolated: false.",
      ],
    });
    return false;
  }
  if (ctx.platform === "win32") {
    const probe = await probeSandbox("win32");
    if (probe.ok) {
      add({
        id: "sandbox",
        level: "ok",
        message:
          "sandbox self-test passed: AppContainer + Job Object (first slice; ADR-0015 lists what it does not cover)",
      });
      return true;
    }
    add({
      id: "sandbox",
      level: "fail",
      message: `sandbox unavailable on win32: ${probe.message}`,
      details: sandboxUnavailableAdvice("win32", false),
    });
    return false;
  }
  if (ctx.platform !== "linux") {
    // Known gap, not a broken install: warn, do not fail.
    add({
      id: "sandbox",
      level: "warn",
      message: `sandbox unavailable on ${ctx.platform}: no OS sandbox is implemented for this platform yet`,
      details: sandboxUnavailableAdvice(ctx.platform, true),
    });
    return false;
  }
  const bwrap = findBwrap();
  if (!bwrap) {
    add({
      id: "sandbox",
      level: "fail",
      message: "bubblewrap (bwrap) not found: the OS sandbox is required, so tools would be refused",
      details: sandboxUnavailableAdvice("linux", true),
    });
    return false;
  }
  const version = await run(bwrap, ["--version"], "linux");
  add({ id: "bwrap", level: "ok", message: `${version ?? "bubblewrap"} at ${bwrap}` });
  const prlimit = findPrlimit();
  add(
    prlimit
      ? { id: "prlimit", level: "ok", message: `prlimit at ${prlimit} (resource limits)` }
      : {
          id: "prlimit",
          level: "fail",
          message: "prlimit (util-linux) not found: resource limits cannot be applied inside the sandbox",
          details: ["sudo apt install util-linux"],
        },
  );
  const probe = await probeSandbox();
  if (probe.ok) {
    add({
      id: "sandbox",
      level: "ok",
      message: `sandbox self-test passed (kernel ${release()}): namespaces, seccomp and limits work`,
    });
    return true;
  }
  add({
    id: "sandbox",
    level: "fail",
    message: `sandbox self-test failed: ${probe.message}`,
    details: sandboxUnavailableAdvice("linux", false),
  });
  return false;
}

/**
 * Windows: leases of sandboxed calls whose processes died are leftovers (an AppContainer profile, ACL grants, a scratch
 * directory). Report them, and remove them when the sandbox helper is available. Leases of running calls are left alone.
 */
async function checkWindowsLeases(add: (c: Check) => void): Promise<void> {
  const dir = leaseDir();
  const listing = await listLeases(dir);
  if (listing.leases.length === 0) {
    add({ id: "sandbox-leftovers", level: "ok", message: `no Windows sandbox lease files in ${dir}` });
    return;
  }
  const before = await readLeases(dir);
  const report = await sweepWindowsSandboxLeases();
  if (!report) {
    add({
      id: "sandbox-leftovers",
      level: "warn",
      message: `${listing.leases.length} Windows sandbox lease file(s) in ${dir}, but the leftover sweep could not run`,
      details: ["The sweep needs the sandbox helper (csc.exe from .NET Framework 4.x)."],
    });
    return;
  }
  const after = await readLeases(dir);
  const remaining = after.valid.length + after.malformed.length;
  const parts = [
    `${report.cleaned.length} leftover(s) of crashed runs removed`,
    `${report.live.length} lease(s) of calls still running (left alone)`,
  ];
  if (report.failed.length > 0) parts.push(`${report.failed.length} leftover(s) could not be removed`);
  if (after.malformed.length > 0) parts.push(`${after.malformed.length} unreadable lease file(s) (left alone)`);
  const warn = report.failed.length > 0 || after.malformed.length > 0;
  add({
    id: "sandbox-leftovers",
    level: warn ? "warn" : "ok",
    message: `Windows sandbox leases in ${dir}: ${before.valid.length + before.malformed.length} found, ${parts.join(", ")}; ${remaining} remain`,
    details: warn
      ? [
          ...report.failed.map((f) => `${f.profile}: ${f.error}`),
          ...after.malformed.map((m) => `${m}: not a CAPFORGE lease file`),
        ]
      : undefined,
  });
}

export function renderChecks(ctx: CliContext, checks: Check[]): string {
  const tag = {
    ok: paint(ctx, "green", "[ ok ]"),
    warn: paint(ctx, "yellow", "[warn]"),
    fail: paint(ctx, "red", "[FAIL]"),
  };
  const lines = [`CAPFORGE doctor (${ctx.platform} ${ctx.arch}, Node ${process.versions.node})`, ""];
  for (const c of checks) {
    lines.push(`  ${tag[c.level]} ${c.message}`);
    for (const d of c.details ?? []) lines.push(`         ${d}`);
  }
  const n = (l: CheckLevel) => checks.filter((c) => c.level === l).length;
  lines.push("", `${n("ok")} ok, ${n("warn")} warning(s), ${n("fail")} failed`);
  return `${lines.join("\n")}\n`;
}

export const doctor: Command = {
  name: "doctor",
  summary: "check this machine: Node, pnpm, jq/sqlite3, state directory and the OS sandbox",
  usage: "capforge doctor [--json] [--strict] [--home <dir>]",
  help: `Checks everything CAPFORGE needs and says how to fix what is missing.

Options:
  --json         machine-readable output: {"ok":bool,"checks":[{id,level,message,details}]}
  --strict       treat warnings as failures (exit 3)
  --home <dir>   state directory to check (default: $CAPFORGE_HOME or ~/.capforge/cli)

Levels: ok, warn (something optional or a known platform gap), FAIL (CAPFORGE cannot work as configured).
On Linux and Windows the sandbox is tested by actually starting it (bubblewrap; AppContainer + Job Object). On macOS
no sandbox exists yet: that is a warning, and \`--no-sandbox\` (development only) is the way to run targets there.
Exit: 0 all fine (warnings allowed), 3 a check failed (or any warning with --strict).`,
  async run(args, ctx) {
    const { values } = parseArgs({
      args,
      options: { json: { type: "boolean" }, strict: { type: "boolean" }, home: { type: "string" } },
      strict: true,
    });
    const home = resolveHome(ctx, values.home);
    const checks = await collectChecks(ctx, home);
    const failed = checks.filter((c) => c.level === "fail").length;
    const warned = checks.filter((c) => c.level === "warn").length;
    const bad = failed > 0 || (values.strict === true && warned > 0);
    if (values.json)
      ctx.io.out(`${JSON.stringify({ ok: !bad, platform: ctx.platform, arch: ctx.arch, checks }, null, 2)}\n`);
    else ctx.io.out(renderChecks(ctx, checks));
    if (bad) {
      throw new CliError(
        "DOCTOR_FAILED",
        values.json
          ? "doctor found problems"
          : `${failed} check(s) failed${values.strict && warned ? `, ${warned} warning(s) (--strict)` : ""}`,
      );
    }
  },
};

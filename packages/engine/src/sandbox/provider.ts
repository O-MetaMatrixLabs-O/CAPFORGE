/**
 * Execution provider selection (ADR-0013).
 *
 * Default everywhere: the OS sandbox is REQUIRED. On Linux that is bubblewrap; on other platforms no sandbox is
 * implemented yet, so execution is refused (SANDBOX_UNAVAILABLE) unless the operator explicitly disables the sandbox.
 *
 * Opt-out (development only): `CAPFORGE_SANDBOX=off` in the environment, or `--no-sandbox` on the CLIs (which sets
 * the same mode). It is loud: a warning on stderr once per process, and every audit record of an execution carries
 * `sandbox.provider = "process"`, `isolated: false`.
 */
import { existsSync } from "node:fs";
import type { ExecutionProvider } from "../interfaces.ts";
import { runSandboxed } from "../sandbox.ts";
import { CapforgeError } from "../util.ts";
import { findBwrap, runInBwrap } from "./bwrap.ts";

export type SandboxMode = "required" | "off";

export const bwrapExecutionProvider: ExecutionProvider = {
  id: "bwrap",
  guarantees: [
    "no-shell",
    "minimal-env",
    "scratch-cwd",
    "timeout",
    "rlimits",
    "no-network",
    "fs-readonly",
    "fs-minimal",
    "pid-isolation",
    "seccomp",
  ],
  run: runInBwrap,
};

/** Explicitly unsandboxed: plain child process. Only reachable through the opt-out. */
export const unsandboxedExecutionProvider: ExecutionProvider = {
  id: "process",
  guarantees: ["no-shell", "minimal-env", "scratch-cwd", "timeout", "rlimits"],
  run: runSandboxed,
};

let warned = false;

/** Parse CAPFORGE_SANDBOX. Unknown values fail closed (required). */
export function sandboxModeFromEnv(env: NodeJS.ProcessEnv = process.env): SandboxMode {
  const v = (env.CAPFORGE_SANDBOX ?? "").trim().toLowerCase();
  return ["off", "0", "false", "no", "disabled"].includes(v) ? "off" : "required";
}

export function executionProviderFor(mode: SandboxMode = sandboxModeFromEnv()): ExecutionProvider {
  if (mode === "off") {
    if (!warned) {
      warned = true;
      process.stderr.write(
        "capforge: WARNING: OS sandbox DISABLED (CAPFORGE_SANDBOX=off / --no-sandbox). Targets run as plain " +
          "processes and can read your files and use the network. Every execution is audited as unsandboxed. " +
          "Use only for development.\n",
      );
    }
    return unsandboxedExecutionProvider;
  }
  return bwrapExecutionProvider;
}

/** Default provider for the current process configuration. */
export function defaultExecutionProvider(): ExecutionProvider {
  return executionProviderFor();
}

/** Human-readable availability check for startup messages; does not run anything. */
export function sandboxStatus(mode: SandboxMode = sandboxModeFromEnv()): {
  mode: SandboxMode;
  available: boolean;
  detail: string;
} {
  if (mode === "off") return { mode, available: false, detail: "disabled by operator (unsandboxed execution)" };
  const bwrap = findBwrap();
  if (!bwrap) {
    return {
      mode,
      available: false,
      detail:
        process.platform === "linux"
          ? "bubblewrap not found: every execution will be refused (SANDBOX_UNAVAILABLE)"
          : `${process.platform}: no sandbox implementation; every execution will be refused (SANDBOX_UNAVAILABLE)`,
    };
  }
  return { mode, available: true, detail: `bubblewrap at ${bwrap}` };
}

const PROBE_EXECUTABLES = ["/usr/bin/true", "/bin/true"];

/**
 * Actually start the sandbox once (runs `true` inside it). Unlike `sandboxStatus` this finds problems that only show
 * when namespaces are created: AppArmor/sysctl restrictions on user namespaces, containers without privileges, ...
 * Returns the refusal message when it does not work. Does not touch the user's files.
 */
export async function probeSandbox(): Promise<{ ok: true } | { ok: false; code: string; message: string }> {
  const exe = PROBE_EXECUTABLES.find((p) => existsSync(p));
  if (!exe)
    return { ok: false, code: "SANDBOX_UNAVAILABLE", message: "no 'true' binary found to test the sandbox with" };
  try {
    const r = await bwrapExecutionProvider.run({
      executable: exe,
      args: [],
      limits: { timeoutMs: 10_000, maxOutputBytes: 4096 },
    });
    return r.exitCode === 0
      ? { ok: true }
      : { ok: false, code: "SANDBOX_FAILED", message: `probe exited with ${r.exitCode}: ${r.stderr.trim()}` };
  } catch (e) {
    return {
      ok: false,
      code: e instanceof CapforgeError ? e.code : "SANDBOX_FAILED",
      message: e instanceof Error ? e.message : String(e),
    };
  }
}

export function assertSandboxCode(e: unknown): e is CapforgeError {
  return e instanceof CapforgeError && (e.code === "SANDBOX_UNAVAILABLE" || e.code === "SANDBOX_FAILED");
}

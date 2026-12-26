/** Startup checks that turn a cryptic later failure into one actionable message. */
import { findBwrap, probeSandbox, type SandboxMode, sandboxModeFromEnv } from "@capforge/engine";
import { CliError } from "./errors.ts";
import { sandboxUnavailableAdvice } from "./guidance.ts";
import type { CliContext } from "./io.ts";

export const MIN_NODE = "22.18.0";

export function compareSemver(a: string, b: string): number {
  const pa = a.split(".").map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

export function checkNode(version: string = process.versions.node): void {
  if (compareSemver(version, MIN_NODE) < 0) {
    throw new CliError(
      "NODE_TOO_OLD",
      `Node.js ${version} is too old: CAPFORGE needs ${MIN_NODE} or newer (it runs TypeScript directly).`,
      ["Install the current LTS from https://nodejs.org/ and re-run."],
    );
  }
}

/** `--no-sandbox` is the explicit, loud development opt-out; it sets the same mode as CAPFORGE_SANDBOX=off. */
export function applySandboxFlag(ctx: CliContext, noSandbox: boolean | undefined): SandboxMode {
  if (noSandbox) {
    ctx.env.CAPFORGE_SANDBOX = "off";
    process.env.CAPFORGE_SANDBOX = "off"; // the engine reads process.env
  }
  return sandboxModeFromEnv(ctx.env);
}

/**
 * Refuse early (exit 3) when the sandbox is required but cannot work, with platform-specific advice. With the sandbox
 * switched off it only prints a one-line reminder: the engine itself prints the full warning and audits every call.
 */
export async function preflightSandbox(ctx: CliContext, mode: SandboxMode): Promise<void> {
  if (mode === "off") {
    ctx.io.err(
      "capforge: sandbox OFF (--no-sandbox / CAPFORGE_SANDBOX=off): targets run unisolated; calls are audited as such.\n",
    );
    return;
  }
  if (ctx.platform === "win32") {
    const probe = await probeSandbox("win32");
    if (!probe.ok) {
      throw new CliError(
        probe.code,
        `the OS sandbox (AppContainer + Job Object) could not start on ${ctx.platform}: ${probe.message}`,
        sandboxUnavailableAdvice("win32", false),
      );
    }
    return;
  }
  if (ctx.platform !== "linux") {
    throw new CliError(
      "SANDBOX_UNAVAILABLE",
      `the OS sandbox is required but is not available on ${ctx.platform}.`,
      sandboxUnavailableAdvice(ctx.platform, true),
    );
  }
  const bwrapMissing = !findBwrap();
  if (bwrapMissing) {
    throw new CliError(
      "SANDBOX_UNAVAILABLE",
      "the OS sandbox is required but bubblewrap (bwrap) was not found.",
      sandboxUnavailableAdvice("linux", true),
    );
  }
  const probe = await probeSandbox();
  if (!probe.ok) {
    throw new CliError(
      probe.code,
      `the OS sandbox could not start: ${probe.message}`,
      sandboxUnavailableAdvice("linux", false),
    );
  }
}

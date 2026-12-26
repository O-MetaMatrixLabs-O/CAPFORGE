/**
 * Light, read-only environment checks for the dashboard (no process is started, nothing is written). The full
 * self-test, including starting the sandbox once, is `capforge doctor`.
 */
import { accessSync, constants } from "node:fs";
import { arch, platform } from "node:os";
import { jqProfile } from "@capforge/adapter-jq";
import { sqlite3Profile } from "@capforge/adapter-sqlite3";
import { resolveExecutable, sandboxStatus } from "@capforge/engine";

export type CheckLevel = "ok" | "warn" | "fail";
export interface EnvironmentCheck {
  id: string;
  level: CheckLevel;
  message: string;
  hint?: string;
}
export interface EnvironmentView {
  platform: string;
  arch: string;
  node: string;
  home: string;
  checks: EnvironmentCheck[];
}

const MIN_NODE = [22, 18, 0] as const;

function nodeOk(version: string): boolean {
  const [a = 0, b = 0, c = 0] = version.split(".").map(Number);
  const [x, y, z] = MIN_NODE;
  return a !== x ? a > x : b !== y ? b > y : c >= z;
}

export async function environmentView(home: string): Promise<EnvironmentView> {
  const checks: EnvironmentCheck[] = [];
  const node = process.versions.node;
  checks.push(
    nodeOk(node)
      ? { id: "node", level: "ok", message: `Node.js ${node}` }
      : { id: "node", level: "fail", message: `Node.js ${node} is too old (needs >= ${MIN_NODE.join(".")})` },
  );

  const sb = sandboxStatus();
  if (sb.mode === "off") {
    checks.push({
      id: "sandbox",
      level: "warn",
      message: "Sandbox is OFF: tools run without isolation",
      hint: "Remove CAPFORGE_SANDBOX=off unless you are developing. Every audit record says isolated: false.",
    });
  } else if (sb.available) {
    checks.push({
      id: "sandbox",
      level: "ok",
      message: `Sandbox required and available (${sb.detail})`,
      hint:
        platform() === "win32"
          ? "This only checks that csc.exe (.NET Framework 4.x) is present. Run `capforge doctor` to start the sandbox once and confirm it works."
          : "This only checks that bubblewrap is installed. Run `capforge doctor` to start the sandbox once and confirm it works.",
    });
  } else if (platform() === "win32") {
    checks.push({
      id: "sandbox",
      level: "fail",
      message: `Sandbox required but not available: ${sb.detail}`,
      hint: "Run `capforge doctor` for details.",
    });
  } else if (platform() === "linux") {
    checks.push({
      id: "sandbox",
      level: "fail",
      message: "Sandbox required but bubblewrap was not found: tool calls will be refused",
      hint: "Run `capforge doctor` for the exact fix.",
    });
  } else {
    checks.push({
      id: "sandbox",
      level: "warn",
      message: `No OS sandbox exists for ${platform()} yet: tool calls are refused unless the sandbox is switched off`,
      hint: "For development only: restart with CAPFORGE_SANDBOX=off (no isolation). Run `capforge doctor` for details.",
    });
  }

  try {
    accessSync(home, constants.R_OK);
    checks.push({ id: "state", level: "ok", message: `State directory ${home}` });
  } catch {
    checks.push({
      id: "state",
      level: "warn",
      message: `State directory ${home} does not exist yet`,
      hint: "It is created by the first `capforge forge`.",
    });
  }

  for (const [name, profile] of [
    ["jq", jqProfile],
    ["sqlite3", sqlite3Profile],
  ] as const) {
    try {
      const path = await resolveExecutable(profile.target.command);
      checks.push({ id: `target:${name}`, level: "ok", message: `${name} found at ${path}` });
    } catch {
      checks.push({
        id: `target:${name}`,
        level: "warn",
        message: `${name} not found on PATH`,
        hint: `Needed for \`capforge forge ${name}\`. Run \`capforge doctor\` for install instructions.`,
      });
    }
  }
  return { platform: platform(), arch: arch(), node, home, checks };
}

/** Actionable, platform-specific advice. Pure functions of their inputs so they can be tested on any OS. */
import { readFileSync } from "node:fs";

export type ReadFile = (path: string) => string | undefined;
export const readProc: ReadFile = (p) => {
  try {
    return readFileSync(p, "utf8").trim();
  } catch {
    return undefined;
  }
};

const TARGET_INSTALL: Record<string, Record<string, string>> = {
  jq: {
    linux: "sudo apt install jq   (Fedora: sudo dnf install jq)",
    darwin: "brew install jq",
    win32: "winget install jqlang.jq   (or: choco install jq)",
  },
  sqlite3: {
    linux: "sudo apt install sqlite3   (Fedora: sudo dnf install sqlite)",
    darwin: "brew install sqlite   (macOS also ships /usr/bin/sqlite3)",
    win32:
      "choco install sqlite   (or download sqlite-tools-win-x64 from https://sqlite.org/download.html and add it to PATH)",
  },
};

export function installHint(command: string, platform: NodeJS.Platform): string {
  return TARGET_INSTALL[command]?.[platform] ?? `install ${command} and make sure it is on your PATH`;
}

/** Why bubblewrap cannot create a sandbox here and what to do about it (Linux). */
export function userNamespaceGuidance(read: ReadFile = readProc): string[] {
  const out: string[] = [];
  if (read("/proc/sys/kernel/apparmor_restrict_unprivileged_userns") === "1") {
    out.push(
      "AppArmor restricts unprivileged user namespaces on this system (Ubuntu 23.10+/24.04 default).",
      "  Option 1 (system-wide, weakens a host hardening measure; this is what CAPFORGE's CI does on a throwaway runner):",
      "    sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0",
      "    (make it permanent with a file in /etc/sysctl.d/)",
      "  Option 2 (narrower): add an AppArmor profile that grants `userns` to /usr/bin/bwrap only (see Ubuntu's documentation",
      "  on restricted unprivileged user namespaces).",
    );
  }
  if (read("/proc/sys/kernel/unprivileged_userns_clone") === "0") {
    out.push(
      "Unprivileged user namespaces are disabled in this kernel: sudo sysctl -w kernel.unprivileged_userns_clone=1",
    );
  }
  if (read("/proc/sys/user/max_user_namespaces") === "0") {
    out.push("User namespaces are limited to 0: sudo sysctl -w user.max_user_namespaces=15000");
  }
  if (out.length === 0) {
    out.push(
      "No sysctl restriction was found. If you run inside a container (Docker, Codespaces, WSL1), the container runtime may",
      "block namespaces: try a VM, WSL2, or a container started with the needed permissions.",
    );
  }
  return out;
}

export function sandboxUnavailableAdvice(platform: NodeJS.Platform, bwrapMissing: boolean): string[] {
  if (platform === "linux") {
    return bwrapMissing
      ? [
          "Install bubblewrap: sudo apt install bubblewrap   (Fedora: sudo dnf install bubblewrap)",
          "Then run: capforge doctor",
        ]
      : userNamespaceGuidance();
  }
  if (platform === "win32") {
    return [
      "The Windows sandbox is a per-run AppContainer + Job Object (docs/adr/0015-windows-sandbox-appcontainer.md).",
      "It builds a small helper with csc.exe from .NET Framework 4.x (part of Windows 10/11) and must be able to change",
      "the ACLs of the target executable and the workspace. Run: capforge doctor",
      "For development only you can run without it by adding --no-sandbox (or CAPFORGE_SANDBOX=off).",
      "Targets then run as ordinary processes with your permissions: they can read your files and use the network.",
      "Every call is audited as unsandboxed. Do not use this with untrusted targets or untrusted agents.",
    ];
  }
  const name = platform === "darwin" ? "macOS" : platform;
  return [
    `There is no OS sandbox for ${name} yet.`,
    "For development only you can run without it by adding --no-sandbox (or CAPFORGE_SANDBOX=off).",
    "Targets then run as ordinary processes with your permissions: they can read your files and use the network.",
    "Every call is audited as unsandboxed. Do not use this with untrusted targets or untrusted agents.",
  ];
}

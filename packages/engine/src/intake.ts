/** Target intake: resolve a local CLI target to a pinned, hashed executable identity. */
import { constants } from "node:fs";
import { access, realpath, stat } from "node:fs/promises";
import { basename, delimiter, isAbsolute, join } from "node:path";
import type { TargetIdentity } from "@capforge/capability-spec";
import { resolveChocolateyShim } from "./sandbox/chocolatey-shim.ts";
import { CapforgeError, sha256, sha256File } from "./util.ts";

export interface LocalCliIntake {
  kind: "local-cli";
  /** Bare command name (resolved on PATH) or an absolute path. */
  command: string;
  license?: string;
  homepage?: string;
}

const COMMAND_NAME = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/;

const WINDOWS_EXECUTABLE_EXTENSIONS = [".exe", ".com"];

export async function resolveExecutable(
  command: string,
  searchPath = process.env.PATH ?? process.env.Path ?? "",
  platform: NodeJS.Platform = process.platform,
): Promise<string> {
  let candidate: string | undefined;
  if (isAbsolute(command)) {
    candidate = command;
  } else if (command.includes("/") || command.includes("\\")) {
    throw new CapforgeError(
      "INTAKE_RELATIVE_PATH",
      "relative executable paths are not accepted; use a command name or an absolute path",
    );
  } else {
    if (!COMMAND_NAME.test(command)) throw new CapforgeError("INTAKE_BAD_NAME", `invalid command name: ${command}`);
    // On Windows an executable is found by appending an extension (jq -> jq.exe); only real
    // executables (.exe, .com) are accepted: .cmd/.bat would need a shell, which CAPFORGE never uses.
    const names =
      platform === "win32"
        ? /\.(exe|com)$/i.test(command)
          ? [command]
          : WINDOWS_EXECUTABLE_EXTENSIONS.map((e) => command + e)
        : [command];
    search: for (const dir of searchPath.split(delimiter)) {
      if (!dir || !isAbsolute(dir)) continue;
      for (const name of names) {
        const p = join(dir, name);
        try {
          await access(p, constants.X_OK);
          if (!(await stat(p)).isFile()) continue;
          candidate = p;
          break search;
        } catch {
          /* keep searching */
        }
      }
    }
  }
  if (!candidate) throw new CapforgeError("INTAKE_NOT_FOUND", `executable not found on PATH: ${command}`);
  const real = await realpath(candidate);
  const st = await stat(real);
  if (!st.isFile()) throw new CapforgeError("INTAKE_NOT_A_FILE", `not a regular file: ${real}`);
  await access(real, constants.X_OK).catch(() => {
    throw new CapforgeError("INTAKE_NOT_EXECUTABLE", `not executable: ${real}`);
  });
  return real;
}

export async function intakeLocalCli(req: LocalCliIntake): Promise<TargetIdentity> {
  let executablePath = await resolveExecutable(req.command);
  // A Chocolatey shim is pinned as the real executable it starts, so the pin covers what actually runs (and the
  // Windows sandbox can grant that file). A shim that cannot be resolved safely is refused.
  const shim = resolveChocolateyShim(executablePath);
  if (shim.kind === "resolved") executablePath = shim.target;
  if (shim.kind === "unresolvable") {
    throw new CapforgeError(
      "INTAKE_SHIM_UNRESOLVED",
      `${executablePath} is a Chocolatey shim that cannot be resolved safely: ${shim.reason}`,
    );
  }
  const executableSha256 = await sha256File(executablePath);
  const name = basename(req.command).replace(/\.(exe|com)$/i, "");
  return {
    id: `target_${name}_${sha256(executablePath + executableSha256).slice(0, 12)}`,
    kind: "local-cli",
    name,
    executablePath,
    executableSha256,
    ...(req.license ? { license: req.license } : {}),
    ...(req.homepage ? { homepage: req.homepage } : {}),
  };
}

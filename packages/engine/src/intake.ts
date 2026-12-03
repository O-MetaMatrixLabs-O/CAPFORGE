/** Target intake: resolve a local CLI target to a pinned, hashed executable identity. */
import { constants } from "node:fs";
import { access, realpath, stat } from "node:fs/promises";
import { delimiter, isAbsolute, join } from "node:path";
import type { TargetIdentity } from "@capforge/capability-spec";
import { CapforgeError, sha256, sha256File } from "./util.ts";

export interface LocalCliIntake {
  kind: "local-cli";
  /** Bare command name (resolved on PATH) or an absolute path. */
  command: string;
  license?: string;
  homepage?: string;
}

const COMMAND_NAME = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/;

export async function resolveExecutable(command: string, searchPath = process.env.PATH ?? ""): Promise<string> {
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
    for (const dir of searchPath.split(delimiter)) {
      if (!dir || !isAbsolute(dir)) continue;
      const p = join(dir, command);
      try {
        await access(p, constants.X_OK);
        candidate = p;
        break;
      } catch {
        /* keep searching */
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
  const executablePath = await resolveExecutable(req.command);
  const executableSha256 = await sha256File(executablePath);
  const name = req.command.split("/").pop() ?? req.command;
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

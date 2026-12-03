/**
 * Confine caller-supplied file paths to an allow-listed workspace directory.
 * Relative paths only; no traversal, no URI forms, no symlinks that escape (or any symlink to the file itself).
 */
import { lstatSync, realpathSync } from "node:fs";
import { isAbsolute, join, resolve, sep } from "node:path";
import { CapforgeError } from "./util.ts";

const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
/** Names Windows treats as devices (with or without an extension). Rejected on every platform so packages stay portable. */
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

export interface WorkspacePathOptions {
  mustExist?: boolean;
}

export function isInsideWorkspace(workspaceDir: string, candidate: string): boolean {
  const ws = resolve(workspaceDir);
  const path = resolve(candidate);
  return path === ws || path.startsWith(ws + sep);
}

/**
 * Resolve `userPath` to an absolute path inside `workspaceDir`. Throws CapforgeError PATH_DENIED
 * or INVALID_INPUT on any violation. Does not create files.
 */
export function resolveWorkspaceFile(workspaceDir: string, userPath: string, opts: WorkspacePathOptions = {}): string {
  const mustExist = opts.mustExist !== false;
  if (typeof userPath !== "string" || userPath.trim() === "") {
    throw new CapforgeError("PATH_DENIED", "database path is required");
  }
  const trimmed = userPath.trim();
  if (trimmed === ":memory:" || trimmed.toLowerCase().startsWith("file:")) {
    throw new CapforgeError("PATH_DENIED", "memory and URI database names are not allowed");
  }
  if (trimmed.includes("\0")) throw new CapforgeError("PATH_DENIED", "database path contains a NUL");
  if (isAbsolute(trimmed) || trimmed.startsWith("~") || trimmed.includes("\\")) {
    throw new CapforgeError("PATH_DENIED", "database path must be a relative workspace path");
  }
  const segments = trimmed.split("/");
  if (
    segments.some(
      (s) => s === "" || s === "." || s === ".." || !SEGMENT.test(s) || s.endsWith(".") || WINDOWS_RESERVED.test(s),
    )
  ) {
    throw new CapforgeError(
      "PATH_DENIED",
      "database path must use safe segments only (no '.', '..', trailing dots, Windows device names or special characters)",
    );
  }
  const ws = resolve(workspaceDir);
  let wsReal: string;
  try {
    wsReal = realpathSync(ws);
  } catch {
    throw new CapforgeError("WORKSPACE_REQUIRED", `workspace directory does not exist: ${ws}`);
  }
  const candidate = resolve(join(wsReal, ...segments));
  if (!isInsideWorkspace(wsReal, candidate)) {
    throw new CapforgeError("PATH_DENIED", "database path escapes the workspace");
  }
  try {
    const st = lstatSync(candidate);
    if (st.isSymbolicLink()) throw new CapforgeError("PATH_DENIED", "database path must not be a symbolic link");
    if (st.isDirectory()) throw new CapforgeError("PATH_DENIED", "database path must be a file, not a directory");
    const real = realpathSync(candidate);
    if (!isInsideWorkspace(wsReal, real)) {
      throw new CapforgeError("PATH_DENIED", "database path resolves outside the workspace");
    }
    return real;
  } catch (e) {
    if (e instanceof CapforgeError) throw e;
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    if (mustExist) throw new CapforgeError("PATH_DENIED", "database file does not exist in the workspace");
    const parent = candidate.slice(0, candidate.lastIndexOf(sep));
    try {
      const parentStat = lstatSync(parent);
      if (parentStat.isSymbolicLink()) {
        throw new CapforgeError("PATH_DENIED", "database parent directory must not be a symbolic link");
      }
      const parentReal = realpathSync(parent);
      if (!isInsideWorkspace(wsReal, parentReal)) {
        throw new CapforgeError("PATH_DENIED", "database parent resolves outside the workspace");
      }
    } catch (pe) {
      if (pe instanceof CapforgeError) throw pe;
      throw new CapforgeError("PATH_DENIED", "database parent directory does not exist in the workspace");
    }
    return candidate;
  }
}

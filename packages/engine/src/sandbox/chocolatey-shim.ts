/**
 * Chocolatey shim resolution for the Windows sandbox (ADR-0015).
 *
 * Chocolatey puts a generated ".exe shim" for each tool in `<ChocolateyInstall>\bin` (normally
 * `C:\ProgramData\chocolatey\bin`). The shim is a small .NET program that starts the real executable, usually under
 * `<ChocolateyInstall>\lib\<package>\tools`. Inside the AppContainer the shim can read itself (it is granted) but not
 * the real executable, so it stops with "Cannot find file at '..\\lib\<pkg>\tools\<tool>.exe'".
 *
 * Instead of granting the shim's target at run time, this module reads the target path out of the shim WITHOUT running
 * it: the path is a string literal in the shim's .NET user-string heap (#US). Intake then pins the REAL executable
 * (path + sha256), so what runs is what is pinned. The sandbox applies the same resolution to packages that were
 * pinned to a shim before this change.
 *
 * Conservative by design: a file is treated as a shim only if it sits in a `bin` directory next to a `lib` directory,
 * is a .NET assembly, and its #US heap has the ShimGen layout (assembly name "shim", the is-GUI flag, the target path,
 * '"', ' ', the baked-in command, and the "Cannot find file at '<path>' (" message naming the same path). Anything
 * else is left alone and runs as before. A recognised shim whose target is missing, is not an .exe/.com, lies outside
 * the sibling `lib` directory, or carries a baked-in command is an error (fail closed), never a silent fallback.
 */
import { readFileSync, realpathSync, statSync } from "node:fs";
import { posix, win32 } from "node:path";
import { CapforgeError } from "../util.ts";

export type ChocolateyShimResolution =
  | { kind: "not-shim" }
  | { kind: "resolved"; shim: string; target: string }
  | { kind: "unresolvable"; shim: string; reason: string };

const MAX_SHIM_BYTES = 4 * 1024 * 1024;

function u16(b: Buffer, o: number): number {
  if (o < 0 || o + 2 > b.length) throw new Error("truncated");
  return b.readUInt16LE(o);
}
function u32(b: Buffer, o: number): number {
  if (o < 0 || o + 4 > b.length) throw new Error("truncated");
  return b.readUInt32LE(o);
}

/** Locate the CLI metadata streams of a .NET PE image. Returns undefined when the file is not a .NET assembly. */
function dotnetStreams(b: Buffer): Map<string, { offset: number; size: number }> | undefined {
  if (b.length < 0x40 || b[0] !== 0x4d || b[1] !== 0x5a) return undefined;
  const pe = u32(b, 0x3c);
  if (pe + 24 > b.length || b.toString("latin1", pe, pe + 4) !== "PE\0\0") return undefined;
  const sections = u16(b, pe + 6);
  const optSize = u16(b, pe + 20);
  const opt = pe + 24;
  const magic = u16(b, opt);
  const ddOffset = magic === 0x10b ? 96 : magic === 0x20b ? 112 : -1;
  if (ddOffset < 0) return undefined;
  const ddCount = u32(b, opt + ddOffset - 4);
  if (ddCount < 15) return undefined;
  const cliRva = u32(b, opt + ddOffset + 14 * 8);
  if (cliRva === 0) return undefined;

  const table = opt + optSize;
  const rvaToOffset = (rva: number): number => {
    for (let i = 0; i < sections; i++) {
      const s = table + 40 * i;
      const vsize = u32(b, s + 8);
      const va = u32(b, s + 12);
      const rawSize = u32(b, s + 16);
      const raw = u32(b, s + 20);
      if (rva >= va && rva < va + Math.max(vsize, rawSize)) {
        const off = raw + (rva - va);
        if (off >= b.length) throw new Error("bad rva");
        return off;
      }
    }
    throw new Error("unmapped rva");
  };

  const cli = rvaToOffset(cliRva);
  const md = rvaToOffset(u32(b, cli + 8));
  if (b.toString("latin1", md, md + 4) !== "BSJB") return undefined;
  let p = md + 16 + u32(b, md + 12);
  const count = u16(b, p + 2);
  p += 4;
  const streams = new Map<string, { offset: number; size: number }>();
  for (let i = 0; i < count && i < 64; i++) {
    const offset = u32(b, p);
    const size = u32(b, p + 4);
    p += 8;
    const end = b.indexOf(0, p);
    if (end < 0 || end - p > 32) throw new Error("bad stream name");
    const name = b.toString("latin1", p, end);
    p = end + 1;
    p = (p + 3) & ~3;
    if (md + offset + size > b.length) throw new Error("stream outside file");
    streams.set(name, { offset: md + offset, size });
  }
  return streams;
}

/** The .NET user-string heap (#US), in order. Each entry is a compressed length, UTF-16LE bytes and a flag byte. */
export function readDotnetUserStrings(b: Buffer): string[] | undefined {
  let streams: Map<string, { offset: number; size: number }> | undefined;
  try {
    streams = dotnetStreams(b);
  } catch {
    return undefined;
  }
  const us = streams?.get("#US");
  if (!streams || !us) return undefined;
  const out: string[] = [];
  let p = us.offset + 1;
  const end = us.offset + us.size;
  try {
    while (p < end && out.length < 100_000) {
      const b0 = b[p] as number;
      let len: number;
      if ((b0 & 0x80) === 0) {
        len = b0;
        p += 1;
      } else if ((b0 & 0xc0) === 0x80) {
        len = ((b0 & 0x3f) << 8) | (b[p + 1] as number);
        p += 2;
      } else if ((b0 & 0xe0) === 0xc0) {
        len = ((b0 & 0x1f) << 24) | ((b[p + 1] as number) << 16) | ((b[p + 2] as number) << 8) | (b[p + 3] as number);
        p += 4;
      } else {
        return undefined;
      }
      if (len === 0) continue;
      if (p + len > end) return undefined;
      out.push(b.toString("utf16le", p, p + len - 1));
      p += len;
    }
  } catch {
    return undefined;
  }
  return out;
}

const CANNOT_FIND = /^Cannot find file at '(.*)' \($/s;

export interface ShimLiterals {
  target: string;
  command: string;
  isGui: boolean;
}

/**
 * Pure: the ShimGen literals of a .NET image, or undefined when the image does not have the ShimGen layout.
 *
 * The shim's Main method declares, in this order, the is-GUI flag ("True"/"False"), the target path, '"', ' ' and
 * the baked-in command, and later builds "Cannot find file at '<path>' (". The #US heap lists literals in the order
 * the compiler emits them, which differs between compilers: the csc.exe of .NET Framework (Chocolatey's shimgen)
 * emits other methods first, Mono's mcs emits Main first. So the sequence is located by content, not by position:
 * exactly one place where <True|False>, <path>, '"', ' ' is followed either directly by the "Cannot find file at"
 * message (empty command) or by <command>, <command + " "> and that message. The message must name the same path.
 * Anything ambiguous is not treated as a shim.
 */
export function readShimLiterals(b: Buffer): ShimLiterals | undefined {
  const us = readDotnetUserStrings(b);
  if (!us?.includes("shim") || !us.includes("shimgen-noop")) return undefined;
  const found: ShimLiterals[] = [];
  for (let i = 0; i + 4 < us.length; i++) {
    const gui = (us[i] as string).toLowerCase();
    if (gui !== "true" && gui !== "false") continue;
    const target = us[i + 1] as string;
    if (!target || us[i + 2] !== '"' || us[i + 3] !== " ") continue;
    const isMsg = (s: string | undefined) => {
      const m = s === undefined ? null : CANNOT_FIND.exec(s);
      return m !== null && m[1] === target;
    };
    if (isMsg(us[i + 4]) || (us[i + 4] === "" && isMsg(us[i + 5]))) {
      found.push({ target, command: "", isGui: gui === "true" });
    } else {
      const command = us[i + 4] as string;
      if (command !== "" && us[i + 5] === `${command} ` && isMsg(us[i + 6])) {
        found.push({ target, command, isGui: gui === "true" });
      }
    }
  }
  return found.length === 1 ? found[0] : undefined;
}

function isFile(p: string): boolean {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
}

function isDirectory(p: string): boolean {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Resolve a Chocolatey shim to the real executable it starts. `path` should be an absolute, real path.
 * Never executes the shim. Does not throw: callers decide whether an unresolvable shim is an error.
 * Windows paths (drive or UNC) use Windows path rules; POSIX paths, used only by tests on Linux, use POSIX rules.
 */
export function resolveChocolateyShim(path: string): ChocolateyShimResolution {
  const windows = /^[A-Za-z]:[\\/]/.test(path) || path.startsWith("\\\\");
  const P = windows ? win32 : posix;
  const sep = windows ? "\\" : "/";

  if (!/\.exe$/i.test(path) || !P.isAbsolute(path)) return { kind: "not-shim" };
  const binDir = P.dirname(path);
  if (P.basename(binDir).toLowerCase() !== "bin") return { kind: "not-shim" };
  const libDir = P.join(P.dirname(binDir), "lib");
  if (!isDirectory(libDir)) return { kind: "not-shim" };

  let buf: Buffer;
  try {
    if (!isFile(path)) return { kind: "not-shim" };
    buf = readFileSync(path);
  } catch {
    return { kind: "not-shim" };
  }
  if (buf.length > MAX_SHIM_BYTES) return { kind: "not-shim" };
  const lit = readShimLiterals(buf);
  if (!lit) return { kind: "not-shim" };

  const bad = (reason: string): ChocolateyShimResolution => ({ kind: "unresolvable", shim: path, reason });
  if (lit.command.trim() !== "") {
    return bad(`the shim adds the baked-in command ${JSON.stringify(lit.command)}, which CAPFORGE does not reproduce`);
  }
  if (lit.target.includes("\0")) return bad("the shim's target path contains a NUL character");
  // The shim resolves its target relative to its own directory: Path.Combine(shimDirectory, path).
  const embedded = windows ? lit.target : lit.target.replace(/\\/g, "/");
  const joined = P.isAbsolute(embedded) ? P.normalize(embedded) : P.resolve(binDir, embedded);
  if (windows && /^\\\\/.test(joined)) return bad(`the shim's target is a UNC or device path: ${joined}`);
  if (!/\.(exe|com)$/i.test(joined)) return bad(`the shim's target is not an .exe or .com file: ${joined}`);
  let target: string;
  let libReal: string;
  try {
    target = realpathSync.native(joined);
    libReal = realpathSync.native(libDir);
  } catch {
    return bad(`the shim's target does not exist: ${joined}`);
  }
  if (!isFile(target)) return bad(`the shim's target is not a regular file: ${target}`);
  const within = (child: string, parent: string) => {
    const c = windows ? child.toLowerCase() : child;
    const p = (windows ? parent.toLowerCase() : parent).replace(/[\\/]+$/, "");
    return c.startsWith(p + sep);
  };
  if (!within(target, libReal)) {
    return bad(`the shim's target ${target} is outside the Chocolatey lib directory ${libReal}`);
  }
  if ((windows ? target.toLowerCase() : target) === (windows ? path.toLowerCase() : path)) {
    return bad("the shim points at itself");
  }
  return { kind: "resolved", shim: path, target };
}

/**
 * For execution: the executable to run and grant. A shim that cannot be resolved safely fails closed
 * (SANDBOX_FAILED) instead of running the shim, which could not start its target inside the sandbox anyway.
 */
export function executableForSandbox(path: string): { executable: string; shim?: string } {
  const r = resolveChocolateyShim(path);
  if (r.kind === "resolved") return { executable: r.target, shim: r.shim };
  if (r.kind === "unresolvable") {
    throw new CapforgeError(
      "SANDBOX_FAILED",
      `${path} is a Chocolatey shim that cannot be resolved safely: ${r.reason}; nothing was executed`,
    );
  }
  return { executable: path };
}

/**
 * Static ELF dependency resolution for building a minimal sandbox filesystem.
 *
 * Reads PT_INTERP and DT_NEEDED / DT_RPATH / DT_RUNPATH from the file itself and resolves libraries the way the
 * dynamic loader would (RPATH/RUNPATH with $ORIGIN, ld.so.conf directories, default directories). It never executes
 * the target (unlike `ldd`, which runs the loader on it). Fail closed: anything unsupported or unresolvable throws,
 * and the caller refuses to run.
 *
 * Limits: 64-bit little-endian ELF only (x86_64, aarch64, riscv64 …); 32-bit ELF (e.g. 32-bit Raspberry Pi OS) is
 * rejected. Libraries loaded at runtime with dlopen() (NSS, gconv, plugins) are not discovered; targets needing them
 * must declare extra read-only paths.
 */
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";
import { CapforgeError } from "../util.ts";

export interface ElfInfo {
  machine: number;
  interpreter?: string;
  needed: string[];
  searchPaths: string[];
}

const PT_LOAD = 1;
const PT_DYNAMIC = 2;
const PT_INTERP = 3;
const DT_NULL = 0n;
const DT_NEEDED = 1n;
const DT_STRTAB = 5n;
const DT_RPATH = 15n;
const DT_RUNPATH = 29n;

function fail(msg: string): never {
  throw new CapforgeError("SANDBOX_UNAVAILABLE", `cannot build the sandbox filesystem: ${msg}`);
}

export function readElf(path: string): ElfInfo {
  const buf = readFileSync(path);
  if (buf.length < 64 || buf.readUInt32BE(0) !== 0x7f454c46) fail(`${path} is not an ELF executable`);
  if (buf[4] !== 2) fail(`${path} is not 64-bit ELF (32-bit targets are not supported by the sandbox yet)`);
  if (buf[5] !== 1) fail(`${path} is not little-endian ELF`);
  const machine = buf.readUInt16LE(0x12);
  const phoff = Number(buf.readBigUInt64LE(0x20));
  const phentsize = buf.readUInt16LE(0x36);
  const phnum = buf.readUInt16LE(0x38);
  const loads: { vaddr: bigint; offset: bigint; filesz: bigint }[] = [];
  let interpreter: string | undefined;
  let dyn: { offset: number; size: number } | undefined;
  for (let i = 0; i < phnum; i++) {
    const o = phoff + i * phentsize;
    if (o + 56 > buf.length) fail(`${path}: truncated program header`);
    const type = buf.readUInt32LE(o);
    const offset = buf.readBigUInt64LE(o + 8);
    const vaddr = buf.readBigUInt64LE(o + 16);
    const filesz = buf.readBigUInt64LE(o + 32);
    if (type === PT_LOAD) loads.push({ vaddr, offset, filesz });
    if (type === PT_INTERP) {
      interpreter = buf
        .subarray(Number(offset), Number(offset + filesz))
        .toString("latin1")
        .replace(/\0.*$/s, "");
    }
    if (type === PT_DYNAMIC) dyn = { offset: Number(offset), size: Number(filesz) };
  }
  const needed: string[] = [];
  const searchPaths: string[] = [];
  if (dyn) {
    const entries: { tag: bigint; val: bigint }[] = [];
    for (let o = dyn.offset; o + 16 <= dyn.offset + dyn.size && o + 16 <= buf.length; o += 16) {
      const tag = buf.readBigInt64LE(o);
      if (tag === DT_NULL) break;
      entries.push({ tag, val: buf.readBigUInt64LE(o + 8) });
    }
    const strtabVaddr = entries.find((e) => e.tag === DT_STRTAB)?.val;
    if (strtabVaddr === undefined) fail(`${path}: dynamic section without a string table`);
    const seg = loads.find((l) => strtabVaddr >= l.vaddr && strtabVaddr < l.vaddr + l.filesz);
    if (!seg) fail(`${path}: string table outside loadable segments`);
    const strtab = Number(strtabVaddr - seg.vaddr + seg.offset);
    const str = (off: bigint) => {
      const start = strtab + Number(off);
      const end = buf.indexOf(0, start);
      if (start >= buf.length || end < 0) fail(`${path}: bad string offset`);
      return buf.subarray(start, end).toString("latin1");
    };
    const origin = dirname(realpathSync(path));
    for (const e of entries) {
      if (e.tag === DT_NEEDED) needed.push(str(e.val));
      if (e.tag === DT_RPATH || e.tag === DT_RUNPATH) {
        for (const p of str(e.val).split(":")) {
          if (p) searchPaths.push(p.replace(/\$\{?ORIGIN\}?/g, origin));
        }
      }
    }
  }
  return { machine, ...(interpreter ? { interpreter } : {}), needed, searchPaths };
}

let ldConfDirs: string[] | undefined;

/** Directories from /etc/ld.so.conf (one level of `include`), then the loader's defaults. */
export function systemLibraryDirs(): string[] {
  if (ldConfDirs) return ldConfDirs;
  const dirs: string[] = [];
  const readConf = (file: string, depth: number) => {
    let text = "";
    try {
      text = readFileSync(file, "utf8");
    } catch {
      return;
    }
    for (const raw of text.split("\n")) {
      const line = raw.replace(/#.*/, "").trim();
      if (!line) continue;
      const inc = /^include\s+(.+)$/.exec(line);
      if (inc?.[1] && depth < 2) {
        const pattern = inc[1].trim();
        const dir = dirname(pattern);
        const suffix = pattern.endsWith("*.conf") ? ".conf" : "";
        try {
          for (const f of readdirSync(dir).sort()) if (!suffix || f.endsWith(suffix)) readConf(join(dir, f), depth + 1);
        } catch {
          /* missing include dir */
        }
      } else if (isAbsolute(line)) dirs.push(line);
    }
  };
  readConf("/etc/ld.so.conf", 0);
  dirs.push("/lib64", "/usr/lib64", "/lib", "/usr/lib");
  ldConfDirs = [...new Set(dirs)];
  return ldConfDirs;
}

export interface ResolvedFile {
  /** Path the loader will ask for inside the sandbox. */
  path: string;
  /** Real file on the host to bind there. */
  source: string;
}

/** Executable, interpreter and all transitive DT_NEEDED libraries, ready to bind read-only. */
export function resolveElfClosure(executable: string): ResolvedFile[] {
  const out = new Map<string, ResolvedFile>();
  const add = (path: string) => {
    if (!out.has(path)) out.set(path, { path, source: realpathSync(path) });
  };
  add(executable);
  const root = readElf(executable);
  if (root.interpreter) {
    if (!existsSync(root.interpreter)) fail(`interpreter ${root.interpreter} not found`);
    add(root.interpreter);
  }
  const queue: { name: string; from: ElfInfo }[] = root.needed.map((name) => ({ name, from: root }));
  const seen = new Set<string>();
  while (queue.length) {
    const item = queue.shift() as { name: string; from: ElfInfo };
    if (seen.has(item.name)) continue;
    seen.add(item.name);
    let found: string | undefined;
    if (item.name.includes("/")) found = existsSync(item.name) ? item.name : undefined;
    else {
      for (const dir of [...item.from.searchPaths, ...systemLibraryDirs()]) {
        const candidate = join(dir, item.name);
        try {
          if (!statSync(candidate).isFile()) continue;
          const info = readElf(candidate);
          if (info.machine !== root.machine) continue;
          found = candidate;
          break;
        } catch {
          /* not here, or a different ELF class: keep searching like the loader does */
        }
      }
    }
    if (!found) fail(`shared library ${item.name} needed by ${executable} was not found`);
    add(found);
    const info = readElf(found);
    for (const n of info.needed) queue.push({ name: n, from: info });
  }
  return [...out.values()];
}

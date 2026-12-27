/**
 * Adjacent DLL discovery for the Windows sandbox (ADR-0015).
 *
 * Windows looks for a program's DLLs in the program's own directory first. The AppContainer provider grants only the
 * executable file, so a DLL that sits next to it (and is not readable to ALL APPLICATION PACKAGES) cannot be loaded.
 * This reads the executable's import table and delay-load import table, and the same tables of the DLLs found, and
 * returns the imported DLLs that exist in the executable's directory (following the real path of the executable).
 * System DLLs (System32) are not returned: Windows already lets every AppContainer read them.
 *
 * Static only: the file is never executed. DLLs loaded at run time with LoadLibrary are not discovered. A malformed
 * file yields no extra grants; the launch itself then fails or succeeds on its own.
 */
import { readdirSync, readFileSync, realpathSync } from "node:fs";
import { posix, win32 } from "node:path";

const MAX_FILES = 64;
const MAX_DEPTH = 8;

function rva(b: Buffer, sections: { va: number; vsize: number; rawSize: number; raw: number }[], r: number) {
  for (const s of sections) {
    if (r >= s.va && r < s.va + Math.max(s.vsize, s.rawSize)) {
      const off = s.raw + (r - s.va);
      if (off < b.length) return off;
    }
  }
  return undefined;
}

function cstring(b: Buffer, off: number): string | undefined {
  const end = b.indexOf(0, off);
  if (end < 0 || end - off > 260) return undefined;
  return b.toString("latin1", off, end);
}

/** Names of DLLs in the import and delay-load import tables. Empty for non-PE or malformed files. */
export function readPeImportedDlls(b: Buffer): string[] {
  try {
    if (b.length < 0x40 || b[0] !== 0x4d || b[1] !== 0x5a) return [];
    const pe = b.readUInt32LE(0x3c);
    if (b.toString("latin1", pe, pe + 4) !== "PE\0\0") return [];
    const nsec = b.readUInt16LE(pe + 6);
    const optSize = b.readUInt16LE(pe + 20);
    const opt = pe + 24;
    const magic = b.readUInt16LE(opt);
    const dd = magic === 0x10b ? opt + 96 : magic === 0x20b ? opt + 112 : -1;
    if (dd < 0) return [];
    const count = b.readUInt32LE(dd - 4);
    const sections = [];
    for (let i = 0; i < nsec; i++) {
      const s = opt + optSize + 40 * i;
      sections.push({
        vsize: b.readUInt32LE(s + 8),
        va: b.readUInt32LE(s + 12),
        rawSize: b.readUInt32LE(s + 16),
        raw: b.readUInt32LE(s + 20),
      });
    }
    const names = new Set<string>();
    // Import directory (index 1): 20-byte descriptors, Name RVA at +12, terminated by an all-zero descriptor.
    if (count > 1) {
      const dir = b.readUInt32LE(dd + 8);
      let off = dir ? rva(b, sections, dir) : undefined;
      for (let i = 0; off !== undefined && i < 1024 && off + 20 <= b.length; i++, off += 20) {
        if (b.subarray(off, off + 20).every((x) => x === 0)) break;
        const nameOff = rva(b, sections, b.readUInt32LE(off + 12));
        const name = nameOff === undefined ? undefined : cstring(b, nameOff);
        if (name) names.add(name);
      }
    }
    // Delay-load directory (index 13): 32-byte descriptors, name RVA at +4 (RVA form, attributes bit 0).
    if (count > 13) {
      const dir = b.readUInt32LE(dd + 13 * 8);
      let off = dir ? rva(b, sections, dir) : undefined;
      for (let i = 0; off !== undefined && i < 1024 && off + 32 <= b.length; i++, off += 32) {
        if (b.subarray(off, off + 32).every((x) => x === 0)) break;
        const attrs = b.readUInt32LE(off);
        if ((attrs & 1) === 0) continue; // old VA form: not resolved
        const nameOff = rva(b, sections, b.readUInt32LE(off + 4));
        const name = nameOff === undefined ? undefined : cstring(b, nameOff);
        if (name) names.add(name);
      }
    }
    return [...names];
  } catch {
    return [];
  }
}

/**
 * DLL files next to `executable` (in its directory or the directory of its real path) that it, or one of those DLLs,
 * imports. Only plain file names are considered, so an import written as a path is ignored.
 */
export function adjacentImportedDlls(executable: string): string[] {
  const real = (() => {
    try {
      return realpathSync.native(executable);
    } catch {
      return executable;
    }
  })();
  // Windows paths in production; POSIX paths only occur in tests on Linux.
  const P = /^[A-Za-z]:[\\/]/.test(executable) || executable.startsWith("\\\\") ? win32 : posix;
  const dirs = [...new Set([P.dirname(executable), P.dirname(real)])];
  const listings = new Map<string, Map<string, string>>();
  const find = (name: string): string | undefined => {
    if (!/^[A-Za-z0-9._+-]+$/.test(name)) return undefined;
    for (const d of dirs) {
      let list = listings.get(d);
      if (!list) {
        list = new Map();
        try {
          for (const f of readdirSync(d)) list.set(f.toLowerCase(), f);
        } catch {
          /* unreadable directory: nothing to grant */
        }
        listings.set(d, list);
      }
      const hit = list.get(name.toLowerCase());
      if (hit) return P.join(d, hit);
    }
    return undefined;
  };

  const found: string[] = [];
  const seen = new Set<string>([executable.toLowerCase(), real.toLowerCase()]);
  let frontier = [executable];
  for (let depth = 0; depth < MAX_DEPTH && frontier.length > 0; depth++) {
    const next: string[] = [];
    for (const file of frontier) {
      let imports: string[] = [];
      try {
        imports = readPeImportedDlls(readFileSync(file));
      } catch {
        continue;
      }
      for (const name of imports) {
        const dll = find(name);
        if (!dll || seen.has(dll.toLowerCase())) continue;
        seen.add(dll.toLowerCase());
        found.push(dll);
        next.push(dll);
        if (found.length >= MAX_FILES) return found;
      }
    }
    frontier = next;
  }
  return found;
}

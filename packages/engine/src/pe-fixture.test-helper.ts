/**
 * Test-only builder of tiny PE images, so the shim and PE-import parsers can be tested on any platform without
 * committing binaries. Not imported by production code.
 */

function userStringHeap(strings: string[]): Buffer {
  const parts: Buffer[] = [Buffer.from([0])];
  for (const s of strings) {
    const body = Buffer.concat([Buffer.from(s, "utf16le"), Buffer.from([0])]);
    const len = body.length;
    let prefix: Buffer;
    if (len < 0x80) prefix = Buffer.from([len]);
    else if (len < 0x4000) prefix = Buffer.from([0x80 | (len >> 8), len & 0xff]);
    else {
      prefix = Buffer.alloc(4);
      prefix.writeUInt32BE((0xc0000000 | len) >>> 0);
    }
    parts.push(prefix, body);
  }
  return Buffer.concat(parts);
}

function align4(n: number): number {
  return (n + 3) & ~3;
}

interface PeOptions {
  plus?: boolean;
  clr?: boolean;
  userStrings?: string[];
  imports?: string[];
  delayImports?: string[];
}

/** Build a PE32 (or PE32+) image with optional .NET user strings, imports and delay-load imports. */
export function buildPe(o: PeOptions): Buffer {
  const sectRva = 0x2000;
  const sectRaw = 0x200;
  const body: Buffer[] = [];
  let bodyLen = 0;
  const place = (b: Buffer): number => {
    const rva = sectRva + bodyLen;
    body.push(b);
    bodyLen += b.length;
    return rva;
  };

  let cliRva = 0;
  if (o.clr) {
    const us = userStringHeap(o.userStrings ?? []);
    const strings = Buffer.from("\0shim\0", "latin1");
    const version = Buffer.from("v4.0.30319\0\0", "latin1");
    const streamHeaders =
      8 + 4 + align4("#~".length + 1) + 8 + align4("#US".length + 1) + 8 + align4("#Strings".length + 1);
    const metaHeaderLen = 16 + version.length + streamHeaders;
    const usOff = align4(metaHeaderLen);
    const strOff = align4(usOff + us.length);
    const mdLen = strOff + align4(strings.length);
    const md = Buffer.alloc(mdLen);
    md.write("BSJB", 0, "latin1");
    md.writeUInt32LE(version.length, 12);
    version.copy(md, 16);
    let p = 16 + version.length;
    md.writeUInt16LE(3, p + 2);
    p += 4;
    const stream = (off: number, size: number, name: string) => {
      md.writeUInt32LE(off, p);
      md.writeUInt32LE(size, p + 4);
      p += 8;
      md.write(name, p, "latin1");
      p += align4(name.length + 1);
    };
    stream(metaHeaderLen, 0, "#~");
    stream(usOff, us.length, "#US");
    stream(strOff, strings.length, "#Strings");
    us.copy(md, usOff);
    strings.copy(md, strOff);
    const cli = Buffer.alloc(72);
    cli.writeUInt32LE(72, 0);
    const cliPlaceholder = place(cli);
    const mdRva = place(md);
    cli.writeUInt32LE(mdRva, 8);
    cli.writeUInt32LE(md.length, 12);
    cliRva = cliPlaceholder;
  }

  let importRva = 0;
  if (o.imports?.length) {
    const table = Buffer.alloc(20 * (o.imports.length + 1));
    const descRva = place(table);
    o.imports.forEach((name, i) => {
      const n = place(Buffer.from(`${name}\0`, "latin1"));
      table.writeUInt32LE(n, 20 * i + 12);
    });
    importRva = descRva;
  }
  let delayRva = 0;
  if (o.delayImports?.length) {
    const table = Buffer.alloc(32 * (o.delayImports.length + 1));
    const descRva = place(table);
    o.delayImports.forEach((name, i) => {
      const n = place(Buffer.from(`${name}\0`, "latin1"));
      table.writeUInt32LE(1, 32 * i);
      table.writeUInt32LE(n, 32 * i + 4);
    });
    delayRva = descRva;
  }

  const section = Buffer.concat(body);
  const header = Buffer.alloc(sectRaw);
  header.write("MZ", 0, "latin1");
  const pe = 0x80;
  header.writeUInt32LE(pe, 0x3c);
  header.write("PE\0\0", pe, "latin1");
  header.writeUInt16LE(o.plus ? 0x8664 : 0x14c, pe + 4);
  header.writeUInt16LE(1, pe + 6);
  const optSize = o.plus ? 240 : 224;
  header.writeUInt16LE(optSize, pe + 20);
  const opt = pe + 24;
  header.writeUInt16LE(o.plus ? 0x20b : 0x10b, opt);
  const dd = opt + (o.plus ? 112 : 96);
  header.writeUInt32LE(16, dd - 4);
  header.writeUInt32LE(importRva, dd + 8);
  header.writeUInt32LE(o.imports?.length ? 20 * (o.imports.length + 1) : 0, dd + 12);
  header.writeUInt32LE(delayRva, dd + 13 * 8);
  if (o.clr) {
    header.writeUInt32LE(cliRva, dd + 14 * 8);
    header.writeUInt32LE(72, dd + 14 * 8 + 4);
  }
  const s = opt + optSize;
  header.write(".text", s, "latin1");
  header.writeUInt32LE(section.length, s + 8);
  header.writeUInt32LE(sectRva, s + 12);
  header.writeUInt32LE(section.length, s + 16);
  header.writeUInt32LE(sectRaw, s + 20);
  return Buffer.concat([header, section]);
}

/**
 * User strings of a ShimGen shim. `order: "csc"` is the order emitted by the .NET Framework compiler that
 * Chocolatey's shimgen uses (observed on the GitHub windows-latest runner); `order: "mcs"` is Mono's order.
 */
export function shimStrings(target: string, command = "", gui = "False", order: "csc" | "mcs" = "csc"): string[] {
  const main = [
    gui,
    target,
    '"',
    " ",
    // With no baked-in command, csc stores no literal for the empty string; mcs stores "".
    ...(command || order === "mcs" ? [command] : []),
    ...(command ? [`${command} `] : []),
    `Cannot find file at '${target}' (`,
    "). This usually indicates a missing or moved file.",
  ];
  return order === "csc"
    ? ["Calling '{0} {1}'", "shim", "shimgen-noop", "", ...main, "shimgen-noop"]
    : ["shim", ...main, "shimgen-noop"];
}

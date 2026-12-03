import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CliContext } from "./io.ts";

export interface Captured {
  ctx: CliContext;
  out: () => string;
  err: () => string;
}

/** A CLI context that records output. `env` is a copy so tests cannot leak into process.env by accident. */
export function capture(over: Partial<CliContext> = {}): Captured {
  let out = "";
  let err = "";
  const ctx: CliContext = {
    io: {
      out: (t) => {
        out += t;
      },
      err: (t) => {
        err += t;
      },
      color: false,
    },
    env: { ...process.env },
    platform: process.platform,
    arch: process.arch,
    cwd: process.cwd(),
    debug: false,
    ...over,
  };
  return { ctx, out: () => out, err: () => err };
}

export async function tmpHome(prefix = "capforge-cli-test-"): Promise<string> {
  return mkdtemp(join(tmpdir(), prefix));
}

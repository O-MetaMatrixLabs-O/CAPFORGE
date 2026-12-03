/** Output plumbing so commands can be tested without touching the real stdout/stderr. */
export interface Io {
  out(text: string): void;
  err(text: string): void;
  /** Use ANSI colour in human output. */
  color: boolean;
}

export interface CliContext {
  io: Io;
  env: NodeJS.ProcessEnv;
  platform: NodeJS.Platform;
  arch: string;
  cwd: string;
  /** Show stack traces for unexpected errors. */
  debug: boolean;
}

export function processContext(): CliContext {
  const color = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR && process.env.TERM !== "dumb";
  return {
    io: {
      out: (t) => void process.stdout.write(t),
      err: (t) => void process.stderr.write(t),
      color,
    },
    env: process.env,
    platform: process.platform,
    arch: process.arch,
    cwd: process.cwd(),
    debug: process.env.CAPFORGE_DEBUG === "1",
  };
}

const ANSI = { green: "32", yellow: "33", red: "31", dim: "2", bold: "1" } as const;
export function paint(ctx: CliContext, style: keyof typeof ANSI, text: string): string {
  return ctx.io.color ? `\u001b[${ANSI[style]}m${text}\u001b[0m` : text;
}

/** Plain-ASCII table (works in legacy Windows consoles). */
export function table(rows: string[][], header?: string[]): string {
  const all = header ? [header, ...rows] : rows;
  const widths = all[0]?.map((_, i) => Math.max(...all.map((r) => (r[i] ?? "").length))) ?? [];
  const line = (r: string[]) =>
    r
      .map((c, i) => c.padEnd(widths[i] ?? 0))
      .join("  ")
      .trimEnd();
  const out = all.map(line);
  if (header) out.splice(1, 0, widths.map((w) => "-".repeat(w)).join("  "));
  return out.join("\n");
}

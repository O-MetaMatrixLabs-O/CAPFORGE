import type { CliContext } from "../io.ts";

export interface Command {
  name: string;
  summary: string;
  usage: string;
  /** Long help (after the usage line). */
  help: string;
  run(args: string[], ctx: CliContext): Promise<void>;
}

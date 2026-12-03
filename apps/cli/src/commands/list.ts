import { parseArgs } from "node:util";
import { registryFor, resolveHome } from "../env.ts";
import { table } from "../io.ts";
import type { Command } from "./types.ts";

export const list: Command = {
  name: "list",
  summary: "list installed capability packages",
  usage: "capforge list [--json] [--home <dir>]",
  help: `Lists the packages in the local registry (default ~/.capforge/cli/registry): name, version, target, number of
operations, and how many validation cases passed when the package was built.

Options:
  --json         print the registry entries as JSON
  --home <dir>   state directory (default: $CAPFORGE_HOME or ~/.capforge/cli)
Exit: 0 (an empty registry is not an error).`,
  async run(args, ctx) {
    const { values } = parseArgs({
      args,
      options: { json: { type: "boolean" }, home: { type: "string" } },
      strict: true,
    });
    const home = resolveHome(ctx, values.home);
    const entries = await registryFor(home).list();
    if (values.json) {
      ctx.io.out(`${JSON.stringify(entries, null, 2)}\n`);
      return;
    }
    if (entries.length === 0) {
      ctx.io.out(`No packages installed in ${registryFor(home).root}.\nCreate one with: capforge forge jq\n`);
      return;
    }
    ctx.io.out(
      `${table(
        entries.map((e) => [
          e.name,
          e.version,
          e.target.name,
          String(e.operations.length),
          `${e.validation.passed}/${e.validation.total}`,
        ]),
        ["package", "version", "target", "operations", "validation"],
      )}\n`,
    );
  },
};

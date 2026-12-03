import { parseArgs } from "node:util";
import { loadPackage, needsApproval } from "@capforge/engine";
import { resolveHome, resolvePackageRef, workspaceFor } from "../env.ts";
import { CliError } from "../errors.ts";
import { table } from "../io.ts";
import type { Command } from "./types.ts";

export const inspect: Command = {
  name: "inspect",
  summary: "show a package: target pin, operations, permissions and validation results",
  usage: "capforge inspect <package[@version] | directory> [--json] [--home <dir>]",
  help: `Loads a package (verifying every file against checksums.json) and prints what it can do and under which rules.

<package> is a registry name (optionally name@version) or a package directory.

Options:
  --json         print manifest, operations and validation as JSON
  --home <dir>   state directory (default: $CAPFORGE_HOME or ~/.capforge/cli)
Exit: 0 ok, 4 package not found, 1 for a package that fails its integrity check.`,
  async run(args, ctx) {
    const { values, positionals } = parseArgs({
      args,
      options: { json: { type: "boolean" }, home: { type: "string" } },
      allowPositionals: true,
      strict: true,
    });
    const ref = positionals[0];
    if (!ref || positionals.length > 1) {
      throw new CliError(
        "USAGE",
        "inspect needs one package, e.g. 'capforge inspect jq-capabilities' (see 'capforge list')",
      );
    }
    const home = resolveHome(ctx, values.home);
    const { dir } = await resolvePackageRef(ctx, ref, home);
    const pkg = await loadPackage(dir);
    const { manifest, map, report } = pkg;
    const ws = workspaceFor(home, manifest.metadata.name);
    if (values.json) {
      ctx.io.out(
        `${JSON.stringify({ dir, manifest, operations: map.operations, validation: report.summary }, null, 2)}\n`,
      );
      return;
    }
    const t = map.target;
    ctx.io.out(
      `${manifest.metadata.name}@${manifest.metadata.version}\n  ${manifest.metadata.description}\n` +
        `  target      ${t.name}${t.version ? ` ${t.version}` : ""}  (license ${manifest.target.license})\n` +
        `  binary      ${t.executablePath ?? "?"}\n  sha256      ${t.executableSha256 ?? "?"}\n` +
        `  integrity   all files match checksums.json (unsigned: signatures are not implemented)\n` +
        `  validation  ${report.summary.passed}/${report.summary.total} cases passed (${report.ranAt})\n` +
        `  directory   ${dir}\n  workspace   ${ws}\n\n` +
        `${table(
          map.operations.map((o) => [
            o.id,
            o.status,
            o.permissions.join(","),
            needsApproval(o) ? "needs approval" : "no approval",
            o.confidence.toFixed(2),
          ]),
          ["operation", "status", "permissions", "approval", "confidence"],
        )}\n\nThe package pins the binary above. On another machine, forge it again with 'capforge forge ${t.name}'.\n`,
    );
  },
};

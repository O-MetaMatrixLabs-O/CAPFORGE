import { parseArgs } from "node:util";
import { resolveHome } from "../env.ts";
import { CliError } from "../errors.ts";
import { adapterFor, forgeTarget, supportedTargets } from "../forge-core.ts";
import { table } from "../io.ts";
import { applySandboxFlag, checkNode, preflightSandbox } from "../preflight.ts";
import type { Command } from "./types.ts";

export const forge: Command = {
  name: "forge",
  summary: "discover a target, validate it against the real binary and install a capability package",
  usage: "capforge forge <target> [--force] [--json] [--home <dir>] [--no-sandbox]",
  help: `Runs the whole pipeline for a supported target: locate the binary and pin its sha256, run the --version/--help
probes, build the capability map, validate every operation against the real binary, compile a package and install it
into the local registry (default ~/.capforge/cli/registry). Nothing is installed if validation fails.

Targets: ${supportedTargets().join(", ")}   (see \`capforge forge --list\`). Other names are refused with exit 4.

Options:
  --force        rebuild even when an installed package already matches this binary and adapter
  --json         print the result as JSON
  --list         list supported targets
  --home <dir>   state directory (default: $CAPFORGE_HOME or ~/.capforge/cli)
  --no-sandbox   development only: run the target without the OS sandbox (required on Windows/macOS; loud, audited)

Running it twice is safe: a matching package is reused instead of creating another version.
Exit: 0 ok, 3 target not installed / sandbox unavailable, 4 unsupported target, 5 validation failed.`,
  async run(args, ctx) {
    const { values, positionals } = parseArgs({
      args,
      options: {
        force: { type: "boolean" },
        json: { type: "boolean" },
        list: { type: "boolean" },
        home: { type: "string" },
        "no-sandbox": { type: "boolean" },
      },
      allowPositionals: true,
      strict: true,
    });
    if (values.list) {
      ctx.io.out(`${supportedTargets().join("\n")}\n`);
      return;
    }
    const target = positionals[0];
    if (!target || positionals.length > 1) {
      throw new CliError(
        "USAGE",
        `forge needs exactly one target, e.g. 'capforge forge jq' (supported: ${supportedTargets().join(", ")})`,
      );
    }
    checkNode();
    const home = resolveHome(ctx, values.home);
    const mode = applySandboxFlag(ctx, values["no-sandbox"]);
    // Unsupported targets are reported before environment problems.
    adapterFor(target);
    await preflightSandbox(ctx, mode);
    const say = (l: string) => void (!values.json && ctx.io.err(`  ... ${l}\n`));
    const s = await forgeTarget(ctx, target, { home, force: values.force === true, log: say });
    if (values.json) {
      ctx.io.out(`${JSON.stringify(s, null, 2)}\n`);
      return;
    }
    ctx.io.out(
      `${s.reused ? "Already forged" : "Forged"} ${s.package.name}@${s.package.version} (${s.target}${s.targetVersion ? ` ${s.targetVersion}` : ""})\n` +
        `  binary      ${s.executable}\n  sha256      ${s.executableSha256}\n` +
        `  validation  ${s.validation.passed}/${s.validation.total} cases passed against the real binary\n` +
        `  package     ${s.package.dir}\n${s.workspace ? `  workspace   ${s.workspace}\n` : ""}\n` +
        `${table(
          s.operations.map((o) => [
            o.id,
            o.status,
            o.permissions.join(","),
            o.needsApproval ? "needs approval" : "no approval",
          ]),
          ["operation", "status", "permissions", "approval"],
        )}\n\nNext: capforge mcp-config ${s.package.name}    (client config)   |   capforge serve ${s.package.name}   (run it)\n`,
    );
  },
};

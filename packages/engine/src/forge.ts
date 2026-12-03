/** End-to-end pipeline for a local CLI target: intake -> inspect -> synthesize -> validate -> compile. */
import type { AdapterProfile, CapabilityMap, ValidationReport } from "@capforge/capability-spec";
import { compilePackage, type LoadedPackage } from "./compiler.ts";
import { inspectLocalCli } from "./inspect.ts";
import { intakeLocalCli } from "./intake.ts";
import { synthesizeCapabilityMap } from "./synthesize.ts";
import { applyValidation, runValidation } from "./validate.ts";

export interface ForgeResult {
  map: CapabilityMap;
  report: ValidationReport;
  pkg?: LoadedPackage;
}

export interface ForgeOptions {
  outDir?: string;
  packageVersion?: string;
  workspaceDir?: string;
  /** Called with the workspace directory before validation (e.g. to seed a scratch database). */
  prepareWorkspace?: (workspaceDir: string) => Promise<unknown>;
}

export async function forgeLocalCli(profile: AdapterProfile, opts: ForgeOptions = {}): Promise<ForgeResult> {
  const target = await intakeLocalCli({
    kind: "local-cli",
    command: profile.target.command,
    license: profile.target.license,
    homepage: profile.target.homepage,
  });
  const inspection = await inspectLocalCli(target, profile);
  const inferred = synthesizeCapabilityMap(inspection, profile);
  if (opts.workspaceDir && opts.prepareWorkspace) await opts.prepareWorkspace(opts.workspaceDir);
  const report = await runValidation(inferred, profile.cases, { workspaceDir: opts.workspaceDir });
  const map = applyValidation(inferred, report);
  if (!opts.outDir) return { map, report };
  const pkg = await compilePackage({
    map,
    report,
    cases: profile.cases,
    outDir: opts.outDir,
    name: `${profile.target.name}-capabilities`,
    version: opts.packageVersion ?? "0.1.0",
    description: `CAPFORGE capability package for ${profile.target.name} (${profile.id}@${profile.version}).`,
  });
  return { map, report, pkg };
}

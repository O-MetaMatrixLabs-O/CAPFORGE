/** discover -> validate -> package -> install for one supported target. Used by `forge` and `demo`. */
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { DEMO_DB, seedSqliteWorkspace } from "@capforge/adapter-sqlite3";
import { CapforgeError, forgeLocalCli, intakeLocalCli, needsApproval } from "@capforge/engine";
import type { RegistryEntry } from "@capforge/registry";
import { ADAPTERS, registryFor, workspaceFor } from "./env.ts";
import { CliError } from "./errors.ts";
import { installHint } from "./guidance.ts";
import type { CliContext } from "./io.ts";

export interface ForgeSummary {
  target: string;
  executable: string;
  executableSha256: string;
  targetVersion: string | undefined;
  package: { name: string; version: string; dir: string };
  /** True when an installed package for this exact binary and adapter already existed and was reused. */
  reused: boolean;
  workspace: string | undefined;
  observedOptions: number;
  operations: { id: string; status: string; permissions: string[]; needsApproval: boolean }[];
  validation: { passed: number; total: number };
}

export function supportedTargets(): string[] {
  return Object.keys(ADAPTERS).sort();
}

export function adapterFor(target: string) {
  const profile = ADAPTERS[target];
  if (!profile) {
    throw new CliError(
      "TARGET_UNSUPPORTED",
      `'${target}' is not a supported target. Supported: ${supportedTargets().join(", ")}.`,
      [
        "CAPFORGE only forges targets that have a reviewed adapter profile (adapters/). Discovery for arbitrary CLIs is on the roadmap, not implemented.",
      ],
    );
  }
  return profile;
}

export async function forgeTarget(
  ctx: CliContext,
  target: string,
  opts: { home: string; force?: boolean; log?: (line: string) => void },
): Promise<ForgeSummary> {
  const log = opts.log ?? (() => undefined);
  const profile = adapterFor(target);
  const registry = registryFor(opts.home);
  const name = `${profile.target.name}-capabilities`;

  log(`locating ${profile.target.command} on PATH and pinning its sha256`);
  let identity: Awaited<ReturnType<typeof intakeLocalCli>>;
  try {
    identity = await intakeLocalCli({
      kind: "local-cli",
      command: profile.target.command,
      license: profile.target.license,
      homepage: profile.target.homepage,
    });
  } catch (e) {
    if (e instanceof CapforgeError && e.code === "INTAKE_NOT_FOUND") {
      throw new CliError("TARGET_NOT_INSTALLED", `${profile.target.command} was not found on your PATH.`, [
        `Install it: ${installHint(profile.target.command, ctx.platform)}`,
        "Then check with: capforge doctor",
      ]);
    }
    throw e;
  }
  const exeSha = identity.executableSha256 as string;
  const exePath = identity.executablePath as string;

  const adapterTag = `${profile.id}@${profile.version}`;
  const existing = (await registry.list())
    .filter((e) => e.name === name && e.target.executableSha256 === exeSha && e.description.includes(adapterTag))
    .filter((e) => e.validation.total > 0 && e.validation.passed === e.validation.total)
    .sort((a, b) => b.installedAt.localeCompare(a.installedAt))[0];
  if (existing && !opts.force) {
    log(
      `already forged: ${existing.name}@${existing.version} matches this binary and adapter (use --force to rebuild)`,
    );
    return summaryFromEntry(opts.home, target, exePath, exeSha, existing, true);
  }

  log("inspecting --version / --help, building the capability map, validating against the real binary");
  const buildDir = join(opts.home, "build", `${name}-${randomUUID()}`);
  try {
    const { entry, map, report } = await registry.withBuildLock(async () => {
      const version = await registry.nextVersion(name);
      const scratch = join(buildDir, "validation-workspace");
      const { map, report, pkg } = await forgeLocalCli(profile, {
        outDir: join(buildDir, "package"),
        packageVersion: version,
        workspaceDir: scratch,
        prepareWorkspace: target === "sqlite3" ? seedSqliteWorkspace : undefined,
      });
      if (report.summary.failed > 0 || !pkg) {
        const failing = report.results
          .filter((r) => !r.passed)
          .map((r) => `${r.operationId}: ${r.name}${r.detail ? ` (${r.detail})` : ""}`);
        throw new CliError(
          "VALIDATION_FAILED",
          `${report.summary.failed} of ${report.summary.total} validation cases failed; nothing was installed.`,
          failing,
        );
      }
      log(`packaging ${name}@${version} and installing it into the registry`);
      return { entry: await registry.install(pkg.dir), map, report };
    });
    let workspace: string | undefined;
    if (target === "sqlite3") {
      workspace = workspaceFor(opts.home, name);
      await mkdir(workspace, { recursive: true });
      if (!existsSync(join(workspace, DEMO_DB))) await seedSqliteWorkspace(workspace, DEMO_DB, exePath);
    }
    return {
      target,
      executable: exePath,
      executableSha256: exeSha,
      targetVersion: map.target.version,
      package: { name: entry.name, version: entry.version, dir: entry.path },
      reused: false,
      workspace,
      observedOptions: map.observedOptions.length,
      operations: map.operations.map((o) => ({
        id: o.id,
        status: o.status,
        permissions: o.permissions,
        needsApproval: needsApproval(o),
      })),
      validation: { passed: report.summary.passed, total: report.summary.total },
    };
  } finally {
    await rm(buildDir, { recursive: true, force: true });
  }
}

function summaryFromEntry(
  home: string,
  target: string,
  exePath: string,
  exeSha: string,
  e: RegistryEntry,
  reused: boolean,
): ForgeSummary {
  const sqlite = target === "sqlite3";
  return {
    target,
    executable: exePath,
    executableSha256: exeSha,
    targetVersion: e.target.version,
    package: { name: e.name, version: e.version, dir: e.path },
    reused,
    workspace: sqlite ? workspaceFor(home, e.name) : undefined,
    observedOptions: 0,
    operations: e.operations.map((o) => ({
      id: o.id,
      status: o.status,
      permissions: o.permissions,
      needsApproval: o.requiresApproval,
    })),
    validation: e.validation,
  };
}

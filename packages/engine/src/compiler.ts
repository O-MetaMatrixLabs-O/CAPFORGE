/**
 * Capability compiler: turns a validated capability map into a portable, integrity-checked
 * Capability Package directory. Layout (v0.1):
 *
 *   manifest.yaml                 package identity, target pin, operations summary, file index
 *   capability-map.json           full Capability Specification document
 *   schemas/<op>.input.json       JSON Schema per operation input
 *   schemas/<op>.output.json      JSON Schema per operation output
 *   tests/cases.json              validation cases (re-runnable)
 *   validation/report.json        validation results against the real target
 *   security/permissions.json     permission classes, approval requirements, side effects
 *   mcp/server.json               template for exposing the package with `capforge serve` (stdio)
 *   documentation/README.md       generated operation reference
 *   checksums.json                sha256 of every other file (signatures: Planned)
 */
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import {
  CapabilityMap,
  PackageManifest,
  SPEC_VERSION,
  type ValidationCase,
  ValidationCase as ValidationCaseSchema,
  ValidationReport,
} from "@capforge/capability-spec";
import { parse as parseYaml, stringify as toYaml } from "yaml";
import { needsApproval } from "./policy.ts";
import { CapforgeError, nowIso, sha256 } from "./util.ts";

export interface CompileOptions {
  map: CapabilityMap;
  report: ValidationReport;
  cases: readonly ValidationCase[];
  outDir: string;
  name: string;
  version: string;
  description: string;
}

export interface LoadedPackage {
  dir: string;
  manifest: PackageManifest;
  map: CapabilityMap;
  report: ValidationReport;
  cases: ValidationCase[];
}

const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`;

export async function compilePackage(opts: CompileOptions): Promise<LoadedPackage> {
  const { map, report, cases, outDir } = opts;
  if ((await readdir(outDir).catch(() => [])).length > 0) {
    throw new CapforgeError("PACKAGE_DIR_NOT_EMPTY", `refusing to compile into non-empty directory: ${outDir}`);
  }
  const files = new Map<string, string>();
  files.set("capability-map.json", json(map));
  for (const op of map.operations) {
    files.set(`schemas/${op.id}.input.json`, json(op.input));
    files.set(`schemas/${op.id}.output.json`, json(op.output));
  }
  files.set("tests/cases.json", json(cases));
  files.set("validation/report.json", json(report));
  files.set(
    "security/permissions.json",
    json(
      map.operations.map((op) => ({
        operationId: op.id,
        permissions: op.permissions,
        requiresApproval: needsApproval(op),
        sideEffects: op.sideEffects,
        limits: op.execution.limits,
      })),
    ),
  );
  files.set(
    "mcp/server.json",
    json({
      transport: "stdio",
      command: "capforge",
      args: [
        "serve",
        "<package-name-or-directory>",
        "--grant",
        map.operations
          .filter((o) => !needsApproval(o))
          .map((o) => o.id)
          .join(","),
      ],
      note:
        "Template only. Run `capforge mcp-config <package>` for a ready-to-paste client configuration with absolute paths " +
        "for this machine. The package pins the target executable's absolute path and sha256 on the machine it was forged on, " +
        "so forge it again (`capforge forge <target>`) on another machine.",
    }),
  );
  files.set("documentation/README.md", renderDocs(opts));

  const manifest = PackageManifest.parse({
    apiVersion: "capforge.metamatrixlabs/v0.1",
    kind: "CapabilityPackage",
    metadata: {
      name: opts.name,
      version: opts.version,
      description: opts.description,
      createdAt: nowIso(),
      specVersion: SPEC_VERSION,
    },
    target: {
      name: map.target.name,
      ...(map.target.version ? { version: map.target.version } : {}),
      ...(map.target.executableSha256 ? { executableSha256: map.target.executableSha256 } : {}),
      license: map.target.license ?? "UNKNOWN",
      ...(map.target.homepage ? { homepage: map.target.homepage } : {}),
    },
    operations: map.operations.map((o) => ({
      id: o.id,
      permissions: o.permissions,
      requiresApproval: needsApproval(o),
      status: o.status,
    })),
    files: {
      capabilityMap: "capability-map.json",
      validationReport: "validation/report.json",
      tests: "tests/cases.json",
      permissions: "security/permissions.json",
      checksums: "checksums.json",
    },
    integrity: { algorithm: "sha256", signatures: [] },
  });
  files.set("manifest.yaml", toYaml(manifest));

  const checksums: Record<string, string> = {};
  for (const [rel, content] of [...files.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const p = join(outDir, rel);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, content, { flag: "wx" });
    checksums[rel] = sha256(content);
  }
  await writeFile(join(outDir, "checksums.json"), json({ algorithm: "sha256", files: checksums }), { flag: "wx" });
  return loadPackage(outDir);
}

async function walk(dir: string, root = dir): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isSymbolicLink())
      throw new CapforgeError("PACKAGE_SYMLINK", `symlinks are not allowed in packages: ${relative(root, p)}`);
    if (e.isDirectory()) out.push(...(await walk(p, root)));
    else out.push(relative(root, p).split(sep).join("/")); // manifest keys are always forward-slash
  }
  return out;
}

/** Load a package and verify integrity: every file listed with a matching digest, and no unlisted files. */
export async function loadPackage(dir: string): Promise<LoadedPackage> {
  const sums = JSON.parse(await readFile(join(dir, "checksums.json"), "utf8")) as {
    algorithm: string;
    files: Record<string, string>;
  };
  if (sums.algorithm !== "sha256") throw new CapforgeError("PACKAGE_INTEGRITY", "unsupported checksum algorithm");
  const present = (await walk(dir)).filter((f) => f !== "checksums.json").sort();
  const listed = Object.keys(sums.files).sort();
  const unlisted = present.filter((f) => !listed.includes(f));
  const missing = listed.filter((f) => !present.includes(f));
  if (unlisted.length || missing.length) {
    throw new CapforgeError(
      "PACKAGE_INTEGRITY",
      `file set mismatch (unlisted: ${unlisted.join(",") || "-"}; missing: ${missing.join(",") || "-"})`,
    );
  }
  for (const f of listed) {
    const digest = sha256(await readFile(join(dir, f)));
    if (digest !== sums.files[f]) throw new CapforgeError("PACKAGE_INTEGRITY", `checksum mismatch: ${f}`);
  }
  const manifest = PackageManifest.parse(parseYaml(await readFile(join(dir, "manifest.yaml"), "utf8")));
  const map = CapabilityMap.parse(JSON.parse(await readFile(join(dir, manifest.files.capabilityMap), "utf8")));
  const report = ValidationReport.parse(JSON.parse(await readFile(join(dir, manifest.files.validationReport), "utf8")));
  const cases = ValidationCaseSchema.array().parse(JSON.parse(await readFile(join(dir, manifest.files.tests), "utf8")));
  if (map.target.executableSha256 !== manifest.target.executableSha256) {
    throw new CapforgeError("PACKAGE_INTEGRITY", "manifest and capability map disagree on the target executable pin");
  }
  return { dir, manifest, map, report, cases };
}

function renderDocs(opts: CompileOptions): string {
  const { map, report } = opts;
  const lines = [
    `# ${opts.name} ${opts.version}`,
    "",
    opts.description,
    "",
    `Target: **${map.target.name}** ${map.target.version ?? "(version unknown)"} — license ${map.target.license ?? "unknown"}`,
    `Executable pin (sha256): \`${map.target.executableSha256 ?? "none"}\``,
    `Validation: ${report.summary.passed}/${report.summary.total} cases passed at ${report.ranAt}`,
    "",
    "> Generated by CAPFORGE. Statuses come from validation against the real binary; 'inferred' means not verified.",
    "",
    "## Operations",
    "",
  ];
  for (const op of map.operations) {
    lines.push(
      `### \`${op.id}\` — ${op.title}`,
      "",
      op.description,
      "",
      `- Status: **${op.status}** (confidence ${op.confidence})`,
      `- Permissions: ${op.permissions.join(", ")}; approval required: ${needsApproval(op) ? "yes" : "no"}`,
      `- Side effects: ${op.sideEffects.length ? op.sideEffects.join("; ") : "none"}`,
      `- Limits: timeout ${op.execution.limits.timeoutMs} ms, max output ${op.execution.limits.maxOutputBytes} bytes`,
      `- Failure codes: ${op.failureModes.map((f) => f.code).join(", ")}`,
      "",
    );
  }
  lines.push("## Not exposed", "");
  for (const n of map.notExposed) lines.push(`- ${n.feature} — ${n.status}: ${n.reason}`);
  lines.push("", "## Limitations", "", ...map.limitations.map((l) => `- ${l}`), "");
  return lines.join("\n");
}

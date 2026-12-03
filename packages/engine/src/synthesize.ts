/**
 * Capability synthesis: combine inspection evidence with a declarative adapter profile.
 * An operation template is offered only if every option it depends on was observed in the target's
 * own help output; otherwise it is recorded as unsupported with the reason. Synthesized operations
 * start as "inferred" and only become "verified" after validation against the real binary.
 */
import {
  type AdapterProfile,
  CapabilityMap,
  type Operation,
  SPEC_VERSION,
  type UnexposedFeature,
} from "@capforge/capability-spec";
import type { InspectionReport } from "./inspect.ts";
import { nowIso } from "./util.ts";

export const ENGINE_VERSION = "0.1.0";

export function synthesizeCapabilityMap(report: InspectionReport, profile: AdapterProfile): CapabilityMap {
  const byFlag = new Map<string, string>();
  for (const o of report.observedOptions) {
    if (o.short) byFlag.set(o.short, o.evidenceId);
    if (o.long) byFlag.set(o.long, o.evidenceId);
  }

  const operations: Operation[] = [];
  const notExposed: UnexposedFeature[] = [];
  for (const tpl of profile.operations) {
    const missing = tpl.requiresOptions.filter((f) => !byFlag.has(f));
    if (missing.length > 0) {
      notExposed.push({
        feature: tpl.id,
        status: "unsupported",
        reason: `required option(s) not observed in target help output: ${missing.join(", ")}`,
        evidence: ["ev:help"],
      });
      continue;
    }
    const { requiresOptions, ...rest } = tpl;
    const extraProbeIds = report.evidence
      .map((e) => e.id)
      .filter((id) => id.startsWith("ev:") && !id.includes("#") && id !== "ev:version" && id !== "ev:help");
    operations.push({
      ...rest,
      status: "inferred",
      confidence: 0.6,
      evidence: ["ev:version", "ev:help", ...extraProbeIds, ...requiresOptions.map((f) => byFlag.get(f) as string)],
      compatibility: {
        testedVersions: [],
        versionRange: profile.target.versionRange,
      },
    });
  }

  const usedFlags = new Set(profile.operations.flatMap((o) => o.requiresOptions));
  for (const o of report.observedOptions) {
    const key = o.long ?? o.short ?? "";
    if (usedFlags.has(key) || (o.short && usedFlags.has(o.short))) continue;
    const excludedReason = profile.excludedOptions[key] ?? (o.short ? profile.excludedOptions[o.short] : undefined);
    notExposed.push({
      feature: `option ${[o.short, o.long].filter(Boolean).join(", ")}`,
      status: excludedReason ? "inaccessible" : "inferred",
      reason: excludedReason ?? "observed in help output but not mapped to an operation by the adapter profile",
      evidence: [o.evidenceId],
    });
  }

  return CapabilityMap.parse({
    specVersion: SPEC_VERSION,
    target: report.target,
    generatedAt: nowIso(),
    generator: { name: "capforge-engine", version: ENGINE_VERSION, profile: `${profile.id}@${profile.version}` },
    evidence: report.evidence,
    observedOptions: report.observedOptions,
    operations,
    notExposed,
    limitations: profile.limitations,
  });
}

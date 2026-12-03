/**
 * Inspection (REA-inspired, intentionally narrow): run declared, read-only probes (--version, --help)
 * inside the sandbox and record every finding as Evidence with provenance (argv, stream, content hash).
 * Help parsing is heuristic: each parsed option carries the evidence id of the line it came from.
 */
import type { AdapterProfile, Evidence, ObservedOption, TargetIdentity } from "@capforge/capability-spec";
import type { ExecutionProvider } from "./interfaces.ts";
import { defaultExecutionProvider } from "./sandbox/provider.ts";
import type { SandboxRequest } from "./sandbox.ts";
import { CapforgeError, nowIso, sha256 } from "./util.ts";

export interface InspectionReport {
  target: TargetIdentity;
  evidence: Evidence[];
  observedOptions: ObservedOption[];
  version: string | undefined;
}

const PROBE_LIMITS = { timeoutMs: 5_000, maxOutputBytes: 256 * 1024, maxMemoryBytes: 512 * 1024 * 1024, cpuSeconds: 5 };

/**
 * Parse GNU-style option lines, e.g.
 *   "  -n, --null-input          use `null` as the single input value;"
 *   "      --arg name value      set $name to the string value;"
 *   "  -L directory              search modules from the directory;"
 */
const OPTION_LINE =
  /^\s{1,8}(?:(-[A-Za-z0-9])(?:,\s*|\s+(?=--)))?(--[A-Za-z0-9][A-Za-z0-9-]*)?(?:[ =]((?:[a-zA-Z_][\w-]*|<[^>]+>|\[[^\]]+\])(?: (?:[a-zA-Z_][\w-]*|<[^>]+>))*))?\s{2,}(\S.*)$/;
const SHORT_ONLY_LINE = /^\s{1,8}(-[A-Za-z0-9])(?: ((?:[a-zA-Z_][\w-]*)(?: [a-zA-Z_][\w-]*)*))?\s{2,}(\S.*)$/;
/** sqlite3-style single-dash long options, e.g. "  -readonly            open the database read-only". */
const SINGLE_DASH_LONG =
  /^\s{1,8}(-[A-Za-z][A-Za-z0-9-]{1,})(?: ((?:[A-Za-z][A-Za-z0-9.|_-]*|ARGS\.\.\.)(?: [A-Za-z][A-Za-z0-9.|_-]*)*))?\s{2,}(\S.*)$/;

export function parseHelpOptions(
  helpText: string,
  helpEvidenceId: string,
): {
  options: ObservedOption[];
  lineEvidence: Evidence[];
} {
  const options: ObservedOption[] = [];
  const lineEvidence: Evidence[] = [];
  const lines = helpText.split(/\r?\n/); // Windows tools emit CRLF; `.` in the option regexes does not match \r;
  lines.forEach((line, index) => {
    const m = OPTION_LINE.exec(line);
    let short: string | undefined;
    let long: string | undefined;
    let argument: string | undefined;
    let description: string | undefined;
    if (m && (m[1] || m[2])) {
      [, short, long, argument, description] = m;
    } else {
      const s = SHORT_ONLY_LINE.exec(line);
      if (s) {
        [, short, argument, description] = s;
      } else {
        const d = SINGLE_DASH_LONG.exec(line);
        if (!d) return;
        // Treat multi-character single-dash flags as "short" so requiresOptions can name them
        // the way the binary spells them (`-readonly`, not `--readonly`).
        [, short, argument, description] = d;
      }
    }
    const evidenceId = `${helpEvidenceId}#L${index + 1}`;
    lineEvidence.push({
      id: evidenceId,
      kind: "derived",
      summary: `option ${[short, long].filter(Boolean).join(", ")} parsed from help output line ${index + 1}`,
      source: { method: "process-output" },
      excerpt: line.trim(),
      collectedAt: nowIso(),
    });
    options.push({
      ...(short ? { short } : {}),
      ...(long ? { long } : {}),
      ...(argument ? { argument } : {}),
      description: (description ?? "").trim(),
      evidenceId,
    });
  });
  return { options, lineEvidence };
}

export async function inspectLocalCli(
  target: TargetIdentity,
  profile: AdapterProfile,
  provider: ExecutionProvider = defaultExecutionProvider(),
): Promise<InspectionReport> {
  const runSandboxed = (req: SandboxRequest) => provider.run(req);
  if (target.kind !== "local-cli" || !target.executablePath) {
    throw new CapforgeError("INSPECT_UNSUPPORTED_TARGET", `inspection not implemented for target kind ${target.kind}`);
  }
  const evidence: Evidence[] = [];

  const versionArgs = profile.probes.version.args;
  const v = await runSandboxed({ executable: target.executablePath, args: versionArgs, limits: PROBE_LIMITS });
  const versionText = (v.stdout || v.stderr).trim();
  const versionMatch = new RegExp(profile.probes.version.pattern, "m").exec(versionText);
  const version = versionMatch?.[1];
  evidence.push({
    id: "ev:version",
    kind: version ? "observed" : "inferred",
    summary: version ? `target reports version ${version}` : "version probe produced no parsable version",
    source: {
      method: "process-output",
      argv: [target.executablePath, ...versionArgs],
      stream: v.stdout ? "stdout" : "stderr",
      contentSha256: sha256(versionText),
    },
    excerpt: versionText.slice(0, 500),
    collectedAt: nowIso(),
  });

  const helpArgs = profile.probes.help.args;
  const h = await runSandboxed({ executable: target.executablePath, args: helpArgs, limits: PROBE_LIMITS });
  const helpText = h.stdout || h.stderr;
  if (!helpText.trim()) {
    throw new CapforgeError("INSPECT_NO_HELP", "help probe produced no output", { exitCode: h.exitCode });
  }
  evidence.push({
    id: "ev:help",
    kind: "observed",
    summary: `help output captured (${helpText.length} bytes, exit ${h.exitCode})`,
    source: {
      method: "process-output",
      argv: [target.executablePath, ...helpArgs],
      stream: h.stdout ? "stdout" : "stderr",
      contentSha256: sha256(helpText),
    },
    excerpt: helpText.slice(0, 4000),
    collectedAt: nowIso(),
  });
  const { options, lineEvidence } = parseHelpOptions(helpText, "ev:help");
  evidence.push(...lineEvidence);

  for (const probe of profile.probes.additional ?? []) {
    const extra = await runSandboxed({ executable: target.executablePath, args: probe.args, limits: PROBE_LIMITS });
    const textOut = extra.stdout || extra.stderr;
    evidence.push({
      id: `ev:${probe.id}`,
      kind: textOut.trim() ? "observed" : "inferred",
      summary: `${probe.summary} (${textOut.length} bytes, exit ${extra.exitCode})`,
      source: {
        method: "process-output",
        argv: [target.executablePath, ...probe.args],
        stream: extra.stdout ? "stdout" : "stderr",
        contentSha256: sha256(textOut),
      },
      excerpt: textOut.slice(0, 4000),
      collectedAt: nowIso(),
    });
  }

  return { target: { ...target, ...(version ? { version } : {}) }, evidence, observedOptions: options, version };
}

/** Built-in AnalysisEngine for local CLIs: declared --version / --help probes only. */
export const cliProbeEngine = {
  id: "cli-probe",
  supports: ["local-cli"] as const,
  async analyze(target: TargetIdentity, profile?: AdapterProfile) {
    if (!profile)
      throw new CapforgeError(
        "INSPECT_PROFILE_REQUIRED",
        "cli-probe engine needs an adapter profile for its probe definitions",
      );
    const r = await inspectLocalCli(target, profile);
    return { target: r.target, evidence: r.evidence, observedOptions: r.observedOptions };
  },
} satisfies import("./interfaces.ts").AnalysisEngine;

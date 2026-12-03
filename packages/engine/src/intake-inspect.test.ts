import { isAbsolute } from "node:path";
import { jqProfile } from "@capforge/adapter-jq";
import { describe, expect, it } from "vitest";
import { inspectLocalCli, parseHelpOptions } from "./inspect.ts";
import { intakeLocalCli, resolveExecutable } from "./intake.ts";
import { synthesizeCapabilityMap } from "./synthesize.ts";

describe("target intake", () => {
  it("resolves jq on PATH to an absolute, hashed executable", async () => {
    const t = await intakeLocalCli({ kind: "local-cli", command: "jq" });
    expect(isAbsolute(t.executablePath ?? "")).toBe(true);
    expect(t.executableSha256).toMatch(/^[a-f0-9]{64}$/);
  });

  it("rejects relative paths and shell metacharacters", async () => {
    await expect(resolveExecutable("./jq")).rejects.toMatchObject({ code: "INTAKE_RELATIVE_PATH" });
    await expect(resolveExecutable("jq;id")).rejects.toMatchObject({ code: "INTAKE_BAD_NAME" });
    await expect(resolveExecutable("definitely-not-a-real-binary-xyz")).rejects.toMatchObject({
      code: "INTAKE_NOT_FOUND",
    });
  });
});

describe("help parsing", () => {
  it("parses short/long options and arguments, with per-line evidence", () => {
    const help = [
      "Usage: tool [options]",
      "  -n, --null-input          use null",
      "      --arg name value      set $name",
      "  -L directory              search modules",
      "not an option line",
    ].join("\n");
    const { options, lineEvidence } = parseHelpOptions(help, "ev:help");
    expect(options).toEqual([
      { short: "-n", long: "--null-input", description: "use null", evidenceId: "ev:help#L2" },
      { long: "--arg", argument: "name value", description: "set $name", evidenceId: "ev:help#L3" },
      { short: "-L", argument: "directory", description: "search modules", evidenceId: "ev:help#L4" },
    ]);
    expect(lineEvidence.map((e) => e.excerpt)).toContain("-n, --null-input          use null");
  });
});

describe("inspection + synthesis against real jq", () => {
  it("observes jq's version and options, and links operations to evidence", async () => {
    const target = await intakeLocalCli({ kind: "local-cli", command: "jq" });
    const report = await inspectLocalCli(target, jqProfile);
    expect(report.version).toMatch(/^1\./);
    const longs = report.observedOptions.map((o) => o.long);
    expect(longs).toEqual(
      expect.arrayContaining(["--null-input", "--slurp", "--arg", "--sort-keys", "--compact-output"]),
    );

    const map = synthesizeCapabilityMap(report, jqProfile);
    const evalOp = map.operations.find((o) => o.id === "jq.eval");
    expect(evalOp?.status).toBe("inferred"); // not verified until validation runs
    const evidenceIds = new Set(map.evidence.map((e) => e.id));
    for (const id of evalOp?.evidence ?? []) expect(evidenceIds.has(id)).toBe(true);
    expect(map.notExposed.find((n) => n.feature.includes("--from-file"))?.status).toBe("inaccessible");
  });

  it("marks operations unsupported when required options are not observed", async () => {
    const target = await intakeLocalCli({ kind: "local-cli", command: "jq" });
    const report = await inspectLocalCli(target, jqProfile);
    const stripped = { ...report, observedOptions: report.observedOptions.filter((o) => o.long !== "--arg") };
    const map = synthesizeCapabilityMap(stripped, jqProfile);
    expect(map.operations.map((o) => o.id)).not.toContain("jq.eval");
    expect(map.notExposed.find((n) => n.feature === "jq.eval")).toMatchObject({ status: "unsupported" });
  });
});

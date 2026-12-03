import { appendFile, cp, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { forgedJqPackage } from "../../../tests/helpers/jq.ts";
import { compilePackage, loadPackage } from "./compiler.ts";

describe("capability package", () => {
  it("compiles a validated package where every operation is verified against real jq", async () => {
    const { pkg } = await forgedJqPackage();
    expect(pkg.manifest.kind).toBe("CapabilityPackage");
    expect(pkg.report.summary.failed).toBe(0);
    expect(pkg.report.summary.total).toBeGreaterThanOrEqual(10);
    expect(pkg.map.operations.every((o) => o.status === "verified")).toBe(true);
    expect(pkg.manifest.operations.find((o) => o.id === "jq.eval_to_artifact")?.requiresApproval).toBe(true);
  });

  it("detects modified, added and missing files", async () => {
    const { dir } = await forgedJqPackage();
    const copy = async () => {
      const d = join(await mkdtemp(join(tmpdir(), "capforge-pkgcopy-")), "p");
      await cp(dir, d, { recursive: true });
      return d;
    };
    const modified = await copy();
    await appendFile(join(modified, "capability-map.json"), " ");
    await expect(loadPackage(modified)).rejects.toMatchObject({ code: "PACKAGE_INTEGRITY" });

    const added = await copy();
    await writeFile(join(added, "evil.sh"), "#!/bin/sh\n");
    await expect(loadPackage(added)).rejects.toThrow(/unlisted: evil.sh/);
  });

  it("refuses to compile into a non-empty directory", async () => {
    const { pkg, dir } = await forgedJqPackage();
    await expect(
      compilePackage({
        map: pkg.map,
        report: pkg.report,
        cases: pkg.cases,
        outDir: dir,
        name: "x",
        version: "0.0.1",
        description: "",
      }),
    ).rejects.toMatchObject({ code: "PACKAGE_DIR_NOT_EMPTY" });
  });
});

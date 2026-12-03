import { cp, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { forgedJqPackage } from "../../../tests/helpers/jq.ts";
import { compareVersions, FileRegistry } from "./index.ts";

describe("file registry", () => {
  it("installs, lists, searches, loads and (with confirmation) removes packages", async () => {
    const { dir } = await forgedJqPackage();
    const reg = new FileRegistry(await mkdtemp(join(tmpdir(), "capforge-reg-")));
    const entry = await reg.install(dir);
    expect(entry).toMatchObject({ name: "jq-capabilities", version: "0.1.0" });
    await expect(reg.install(dir)).rejects.toMatchObject({ code: "REGISTRY_CONFLICT" });
    expect((await reg.search("jq.eval")).length).toBe(1);
    expect((await reg.search("sqlite")).length).toBe(0);
    expect((await reg.get("jq-capabilities")).map.target.name).toBe("jq");
    await expect(reg.remove("jq-capabilities", "0.1.0", { confirm: false })).rejects.toMatchObject({
      code: "APPROVAL_REQUIRED",
    });
    await reg.remove("jq-capabilities", "0.1.0", { confirm: true });
    expect(await reg.list()).toEqual([]);
  });

  it("two parallel installs of the same version: exactly one wins, the other gets REGISTRY_CONFLICT", async () => {
    const { dir } = await forgedJqPackage();
    const reg = new FileRegistry(await mkdtemp(join(tmpdir(), "capforge-reg-par-")));
    const results = await Promise.allSettled([reg.install(dir), reg.install(dir), reg.install(dir)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results.filter((r) => r.status === "rejected")) {
      expect((r as PromiseRejectedResult).reason).toMatchObject({ code: "REGISTRY_CONFLICT" });
    }
    expect(await reg.list()).toHaveLength(1);
    expect((await reg.get("jq-capabilities")).manifest.metadata.version).toBe("0.1.0");
  });

  it("nextVersion allocates after the highest installed patch and latest() picks the highest semver", async () => {
    const { dir } = await forgedJqPackage();
    const reg = new FileRegistry(await mkdtemp(join(tmpdir(), "capforge-reg-next-")));
    expect(await reg.nextVersion("jq-capabilities")).toBe("0.1.0");
    await reg.install(dir);
    expect(await reg.nextVersion("jq-capabilities")).toBe("0.1.1");
    expect((await reg.latest("jq-capabilities"))?.version).toBe("0.1.0");
    expect(await reg.latest("nope")).toBeUndefined();
  });

  it("treats an unindexed directory at the destination as debris from an interrupted install", async () => {
    const { dir } = await forgedJqPackage();
    const root = await mkdtemp(join(tmpdir(), "capforge-reg-debris-"));
    await mkdir(join(root, "packages", "jq-capabilities", "0.1.0"), { recursive: true });
    await writeFile(join(root, "packages", "jq-capabilities", "0.1.0", "junk"), "x");
    const reg = new FileRegistry(root);
    await reg.install(dir);
    expect((await reg.get("jq-capabilities")).manifest.metadata.version).toBe("0.1.0");
  });

  it("compares versions numerically", () => {
    expect(compareVersions("0.10.0", "0.9.0")).toBe(1);
    expect(compareVersions("1.0.0", "1.0.0")).toBe(0);
    expect(compareVersions("0.1.2", "0.1.10")).toBe(-1);
    expect(compareVersions("1.0", "1.0.0")).toBe(0);
  });
});

describe("portable registry", () => {
  it("stores entry paths relative to the root so the directory can be moved, and still reads old absolute indexes", async () => {
    const { dir } = await forgedJqPackage();
    const root = await mkdtemp(join(tmpdir(), "capforge-reg-a-"));
    const reg = new FileRegistry(root);
    const entry = await reg.install(dir);
    expect(entry.path).toBe(join(root, "packages", "jq-capabilities", "0.1.0"));
    const onDisk = JSON.parse(await readFile(join(root, "index.json"), "utf8"));
    expect(onDisk.entries[0].path).toBe("packages/jq-capabilities/0.1.0");

    const moved = await mkdtemp(join(tmpdir(), "capforge-reg-b-"));
    await cp(root, moved, { recursive: true });
    const movedReg = new FileRegistry(moved);
    expect((await movedReg.get("jq-capabilities")).manifest.metadata.version).toBe("0.1.0");
    expect((await movedReg.list())[0]?.path).toBe(join(moved, "packages", "jq-capabilities", "0.1.0"));

    // An index written before this change holds absolute paths of the old location.
    onDisk.entries[0].path = join(tmpdir(), "gone", "packages", "jq-capabilities", "0.1.0");
    await writeFile(join(moved, "index.json"), JSON.stringify(onDisk));
    expect((await movedReg.get("jq-capabilities")).manifest.metadata.name).toBe("jq-capabilities");
  });
});

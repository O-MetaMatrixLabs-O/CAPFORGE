import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { forgedJqPackage } from "../../../tests/helpers/jq.ts";
import { FileRegistry } from "./index.ts";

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
});

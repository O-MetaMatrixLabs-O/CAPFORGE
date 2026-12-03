import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { jqProfile } from "@capforge/adapter-jq";
import type { CapabilityMap } from "@capforge/capability-spec";
import { forgeLocalCli, type LoadedPackage } from "@capforge/engine";

let cached: Promise<{ map: CapabilityMap; pkg: LoadedPackage; dir: string }> | undefined;

/** Forge (once per test file) a real jq capability package into a temp directory. */
export function forgedJqPackage() {
  cached ??= (async () => {
    const dir = await mkdtemp(join(tmpdir(), "capforge-test-pkg-"));
    const pkgDir = join(dir, "package");
    const { map, pkg } = await forgeLocalCli(jqProfile, { outDir: pkgDir });
    if (!pkg) throw new Error("package not compiled");
    return { map, pkg, dir: pkgDir };
  })();
  return cached;
}

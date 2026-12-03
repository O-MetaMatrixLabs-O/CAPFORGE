import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { seedSqliteWorkspace, sqlite3Profile } from "@capforge/adapter-sqlite3";
import type { CapabilityMap } from "@capforge/capability-spec";
import { forgeLocalCli, type LoadedPackage } from "@capforge/engine";

let cached: Promise<{ map: CapabilityMap; pkg: LoadedPackage; dir: string; workspaceDir: string }> | undefined;

/** Forge (once per test file) a real sqlite3 capability package with a seeded workspace. */
export function forgedSqlite3Package() {
  cached ??= (async () => {
    const root = await mkdtemp(join(tmpdir(), "capforge-test-sqlite3-"));
    const pkgDir = join(root, "package");
    const workspaceDir = join(root, "workspace");
    const { map, pkg } = await forgeLocalCli(sqlite3Profile, {
      outDir: pkgDir,
      workspaceDir,
      prepareWorkspace: seedSqliteWorkspace,
    });
    if (!pkg) throw new Error("package not compiled");
    return { map, pkg, dir: pkgDir, workspaceDir };
  })();
  return cached;
}

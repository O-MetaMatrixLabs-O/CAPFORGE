/**
 * Local filesystem capability registry (v0.1).
 *   <root>/index.json                         registry index
 *   <root>/packages/<name>/<version>/...      installed, integrity-verified package copies
 * Install verifies package integrity first; removal requires explicit confirmation. Index updates are atomic
 * (write temp file, rename) and serialized across processes by a file lock, installs copy into a temp directory
 * and rename it into place, and "latest" means the highest semantic version. Signatures, remote registries,
 * access control and dependency resolution are Planned.
 */
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { cp, mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";
import type { PackageManifest } from "@capforge/capability-spec";
import { CapforgeError, type LoadedPackage, loadPackage, nowIso, withFileLock } from "@capforge/engine";

export interface RegistryEntry {
  name: string;
  version: string;
  description: string;
  target: PackageManifest["target"];
  operations: PackageManifest["operations"];
  installedAt: string;
  path: string;
  validation: { passed: number; total: number };
}

interface RegistryIndex {
  version: 1;
  entries: RegistryEntry[];
}

/** Compare dotted numeric versions (1.2.3); non-numeric parts fall back to string comparison. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.-]/);
  const pb = b.split(/[.-]/);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? "0";
    const y = pb[i] ?? "0";
    const nx = /^\d+$/.test(x);
    const ny = /^\d+$/.test(y);
    const c = nx && ny ? Number(x) - Number(y) : x < y ? -1 : x > y ? 1 : 0;
    if (c !== 0) return c < 0 ? -1 : 1;
  }
  return 0;
}

export class FileRegistry {
  readonly root: string;
  constructor(root: string) {
    this.root = root;
  }

  private async readIndex(): Promise<RegistryIndex> {
    try {
      const index = JSON.parse(await readFile(join(this.root, "index.json"), "utf8")) as RegistryIndex;
      return { ...index, entries: index.entries.map((e) => ({ ...e, path: this.absolutePath(e) })) };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return { version: 1, entries: [] };
      throw e;
    }
  }

  /**
   * Entry paths are stored relative to the registry root (forward slashes) so a registry directory can be copied,
   * moved or shared between Windows and POSIX hosts. Index files written by older versions hold absolute paths;
   * those are kept when they still exist and otherwise re-derived from the root.
   */
  private absolutePath(e: RegistryEntry): string {
    if (isAbsolute(e.path)) {
      return existsSync(e.path) ? e.path : join(this.root, "packages", e.name, e.version);
    }
    return join(this.root, ...e.path.split("/"));
  }

  private async writeIndex(index: RegistryIndex): Promise<void> {
    await mkdir(this.root, { recursive: true });
    const tmp = join(this.root, `index.json.${process.pid}.${randomUUID()}.tmp`);
    const portable: RegistryIndex = {
      ...index,
      entries: index.entries.map((e) => ({ ...e, path: relative(this.root, e.path).split(sep).join("/") })),
    };
    await writeFile(tmp, `${JSON.stringify(portable, null, 2)}\n`);
    await rename(tmp, join(this.root, "index.json")); // atomic: readers never see a half-written index
  }

  private async withIndexLock<T>(fn: () => Promise<T>): Promise<T> {
    await mkdir(this.root, { recursive: true });
    return withFileLock(join(this.root, "index.json"), fn);
  }

  /**
   * Run `fn` while holding the registry's build lock (shared by every process using this root). Package builds
   * allocate a version, compile and install under it, so concurrent builds cannot collide.
   */
  async withBuildLock<T>(fn: () => Promise<T>): Promise<T> {
    await mkdir(this.root, { recursive: true });
    return withFileLock(join(this.root, "build"), fn, { timeoutMs: 120_000, staleMs: 300_000 });
  }

  /** Next free `<series>.<patch>` version for a package name (series defaults to "0.1"). */
  async nextVersion(name: string, series = "0.1"): Promise<string> {
    const prefix = `${series}.`;
    const patches = (await this.list())
      .filter((e) => e.name === name && e.version.startsWith(prefix))
      .map((e) => Number(e.version.slice(prefix.length)))
      .filter((n) => Number.isInteger(n) && n >= 0);
    return `${prefix}${patches.length ? Math.max(...patches) + 1 : 0}`;
  }

  /** Latest installed entry for a name (highest semantic version) without loading the package from disk. */
  async latest(name: string): Promise<RegistryEntry | undefined> {
    return (await this.list())
      .filter((e) => e.name === name)
      .sort((x, y) => compareVersions(x.version, y.version))
      .at(-1);
  }

  async list(): Promise<RegistryEntry[]> {
    return (await this.readIndex()).entries;
  }

  async search(query: string): Promise<RegistryEntry[]> {
    const q = query.toLowerCase();
    return (await this.list()).filter(
      (e) =>
        e.name.includes(q) ||
        e.description.toLowerCase().includes(q) ||
        e.target.name.toLowerCase().includes(q) ||
        e.operations.some((o) => o.id.includes(q)),
    );
  }

  async install(packageDir: string): Promise<RegistryEntry> {
    const src = await loadPackage(packageDir);
    const { name, version, description } = src.manifest.metadata;
    return this.withIndexLock(async () => {
      const index = await this.readIndex();
      if (index.entries.some((e) => e.name === name && e.version === version)) {
        throw new CapforgeError("REGISTRY_CONFLICT", `${name}@${version} is already installed`);
      }
      const dest = join(this.root, "packages", name, version);
      const staging = join(this.root, "packages", name, `.staging-${version}-${randomUUID()}`);
      await mkdir(join(this.root, "packages", name), { recursive: true });
      try {
        await cp(packageDir, staging, { recursive: true, errorOnExist: true, force: false });
        await loadPackage(staging); // verify the copy before it becomes visible
        // A directory at `dest` that is not in the index is debris from an interrupted install.
        if (
          await stat(dest).then(
            () => true,
            () => false,
          )
        )
          await rm(dest, { recursive: true, force: true });
        await rename(staging, dest);
      } finally {
        await rm(staging, { recursive: true, force: true });
      }
      await loadPackage(dest);
      const entry: RegistryEntry = {
        name,
        version,
        description,
        target: src.manifest.target,
        operations: src.manifest.operations,
        installedAt: nowIso(),
        path: dest,
        validation: { passed: src.report.summary.passed, total: src.report.summary.total },
      };
      index.entries.push(entry);
      await this.writeIndex(index);
      return entry;
    });
  }

  /** Load an installed package; without `version` the highest installed version is used. */
  async get(name: string, version?: string): Promise<LoadedPackage> {
    const entry = version
      ? (await this.list()).find((e) => e.name === name && e.version === version)
      : await this.latest(name);
    if (!entry)
      throw new CapforgeError("REGISTRY_NOT_FOUND", `${name}${version ? `@${version}` : ""} is not installed`);
    return loadPackage(entry.path);
  }

  /** Removal is destructive to local registry state, so it requires explicit confirmation. */
  async remove(name: string, version: string, opts: { confirm: boolean }): Promise<void> {
    if (!opts.confirm) throw new CapforgeError("APPROVAL_REQUIRED", "registry removal requires { confirm: true }");
    await this.withIndexLock(async () => {
      const index = await this.readIndex();
      const entry = index.entries.find((e) => e.name === name && e.version === version);
      if (!entry) throw new CapforgeError("REGISTRY_NOT_FOUND", `${name}@${version} is not installed`);
      await rm(entry.path, { recursive: true, force: true });
      index.entries = index.entries.filter((e) => e !== entry);
      await this.writeIndex(index);
    });
  }
}

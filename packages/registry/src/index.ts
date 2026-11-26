/**
 * Local filesystem capability registry (v0.1).
 *   <root>/index.json                         registry index
 *   <root>/packages/<name>/<version>/...      installed, integrity-verified package copies
 * Install verifies package integrity first; removal requires explicit confirmation. Signatures, remote
 * registries, access control and dependency resolution are Planned.
 */
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { PackageManifest } from "@capforge/capability-spec";
import { CapforgeError, type LoadedPackage, loadPackage, nowIso } from "@capforge/engine";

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

export class FileRegistry {
  readonly root: string;
  constructor(root: string) {
    this.root = root;
  }

  private async readIndex(): Promise<RegistryIndex> {
    try {
      return JSON.parse(await readFile(join(this.root, "index.json"), "utf8")) as RegistryIndex;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return { version: 1, entries: [] };
      throw e;
    }
  }

  private async writeIndex(index: RegistryIndex): Promise<void> {
    await mkdir(this.root, { recursive: true });
    const tmp = join(this.root, `index.json.${process.pid}.tmp`);
    await writeFile(tmp, `${JSON.stringify(index, null, 2)}\n`);
    await cp(tmp, join(this.root, "index.json"));
    await rm(tmp, { force: true });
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
    const index = await this.readIndex();
    if (index.entries.some((e) => e.name === name && e.version === version)) {
      throw new CapforgeError("REGISTRY_CONFLICT", `${name}@${version} is already installed`);
    }
    const dest = join(this.root, "packages", name, version);
    await mkdir(join(this.root, "packages", name), { recursive: true });
    await cp(packageDir, dest, { recursive: true, errorOnExist: true, force: false });
    await loadPackage(dest); // verify the installed copy too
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
  }

  async get(name: string, version?: string): Promise<LoadedPackage> {
    const entries = (await this.list()).filter((e) => e.name === name && (!version || e.version === version));
    const entry = entries.at(-1);
    if (!entry)
      throw new CapforgeError("REGISTRY_NOT_FOUND", `${name}${version ? `@${version}` : ""} is not installed`);
    return loadPackage(entry.path);
  }

  /** Removal is destructive to local registry state, so it requires explicit confirmation. */
  async remove(name: string, version: string, opts: { confirm: boolean }): Promise<void> {
    if (!opts.confirm) throw new CapforgeError("APPROVAL_REQUIRED", "registry removal requires { confirm: true }");
    const index = await this.readIndex();
    const entry = index.entries.find((e) => e.name === name && e.version === version);
    if (!entry) throw new CapforgeError("REGISTRY_NOT_FOUND", `${name}@${version} is not installed`);
    await rm(entry.path, { recursive: true, force: true });
    index.entries = index.entries.filter((e) => e !== entry);
    await this.writeIndex(index);
  }
}

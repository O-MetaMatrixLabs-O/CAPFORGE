/** Shared helpers: state home, adapters, package references. */
import { existsSync, statSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { jqProfile } from "@capforge/adapter-jq";
import { sqlite3Profile } from "@capforge/adapter-sqlite3";
import type { AdapterProfile } from "@capforge/capability-spec";
import { stateHome } from "@capforge/engine";
import { FileRegistry, type RegistryEntry } from "@capforge/registry";
import { CliError } from "./errors.ts";
import type { CliContext } from "./io.ts";

export const ADAPTERS: Record<string, AdapterProfile> = { jq: jqProfile, sqlite3: sqlite3Profile };

/** Absolute path of the CLI entry point (what MCP clients must launch). */
export const CLI_BIN = resolve(import.meta.dirname, "bin", "capforge.ts");

export function resolveHome(ctx: CliContext, flag: string | undefined): string {
  if (flag) return resolve(ctx.cwd, flag);
  return stateHome("cli", ctx.env);
}

export function registryFor(home: string): FileRegistry {
  return new FileRegistry(join(home, "registry"));
}

export function workspaceFor(home: string, packageName: string): string {
  return join(home, "workspaces", packageName);
}

export interface PackageRef {
  dir: string;
  name?: string;
  entry?: RegistryEntry;
}

/**
 * A package reference is a directory (anything with a path separator, or an existing directory) or a registry name
 * with an optional `@version`.
 */
export async function resolvePackageRef(ctx: CliContext, ref: string, home: string): Promise<PackageRef> {
  const asPath = resolve(ctx.cwd, ref);
  const looksLikePath = isAbsolute(ref) || /[\\/]/.test(ref) || ref.startsWith(".");
  if (looksLikePath || (existsSync(asPath) && statSync(asPath).isDirectory())) {
    if (!existsSync(join(asPath, "manifest.yaml"))) {
      throw new CliError(
        "PACKAGE_NOT_FOUND",
        `no capability package at ${asPath} (a package directory contains manifest.yaml)`,
        ["Create one with: capforge forge jq", "See what is installed with: capforge list"],
      );
    }
    return { dir: asPath };
  }
  const at = ref.lastIndexOf("@");
  const name = at > 0 ? ref.slice(0, at) : ref;
  const version = at > 0 ? ref.slice(at + 1) : undefined;
  const registry = registryFor(home);
  const entries = await registry.list();
  const entry = version ? entries.find((e) => e.name === name && e.version === version) : await registry.latest(name);
  if (!entry) {
    const have = [...new Set(entries.map((e) => e.name))];
    throw new CliError("PACKAGE_NOT_FOUND", `no installed package named ${ref}`, [
      have.length
        ? `Installed packages: ${have.join(", ")}`
        : "Nothing is installed yet. Create a package with: capforge forge jq",
      `Registry: ${registry.root}`,
    ]);
  }
  return { dir: entry.path, name: entry.name, entry };
}

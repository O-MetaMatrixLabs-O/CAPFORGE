import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { jqProfile } from "@capforge/adapter-jq";
import { compilePackage } from "@capforge/engine";
import { FileRegistry } from "@capforge/registry";
import { describe, expect, it } from "vitest";
import { buildApp } from "./app.ts";

async function freshApp() {
  const home = await mkdtemp(join(tmpdir(), "capforge-rel-"));
  const app = await buildApp({ home, restAllowedPermissions: ["read"] });
  return { home, app };
}

async function makeTarget(app: Awaited<ReturnType<typeof freshApp>>["app"], adapter: string) {
  const t = await app.inject({ method: "POST", url: "/api/targets", payload: { adapter } });
  expect(t.statusCode).toBe(201);
  return t.json().id as string;
}

describe("package registry under concurrency and change", () => {
  it("builds several packages in parallel without 500s, each with its own version", async () => {
    const { app } = await freshApp();
    const id = await makeTarget(app, "jq");
    const results = await Promise.all(
      Array.from({ length: 4 }, () => app.inject({ method: "POST", url: `/api/targets/${id}/package` })),
    );
    expect(results.map((r) => r.statusCode)).toEqual([201, 201, 201, 201]);
    const versions = results.map((r) => r.json().version as string).sort();
    expect(versions).toEqual(["0.1.0", "0.1.1", "0.1.2", "0.1.3"]);
    const listed = (await app.inject({ method: "GET", url: "/api/packages" })).json();
    expect(listed.map((e: { version: string }) => e.version).sort()).toEqual(versions);
    await app.close();
  }, 60_000);

  it("a package built after a version bump uses the new package, not a cached harness for the old one", async () => {
    const { home, app } = await freshApp();
    const id = await makeTarget(app, "jq");
    expect((await app.inject({ method: "POST", url: `/api/targets/${id}/package` })).statusCode).toBe(201);
    const invoke = () =>
      app.inject({
        method: "POST",
        url: "/api/packages/jq-capabilities/operations/jq.eval/invoke",
        payload: { input: { filter: ".", input: 1 } },
      });
    expect((await invoke()).statusCode).toBe(200); // warms any per-package cache

    // A newer version of the same package appears (here: one that no longer offers jq.eval).
    const detail = (await app.inject({ method: "GET", url: `/api/targets/${id}` })).json();
    const map = {
      ...detail.capabilityMap,
      operations: detail.capabilityMap.operations.filter((o: { id: string }) => o.id !== "jq.eval"),
    };
    const built = await compilePackage({
      map,
      report: detail.validation,
      cases: jqProfile.cases,
      outDir: await mkdtemp(join(tmpdir(), "capforge-rel-v2-")),
      name: "jq-capabilities",
      version: "0.9.0",
      description: "newer version",
    });
    await new FileRegistry(join(home, "registry")).install(built.dir);

    const after = await invoke();
    expect(after.statusCode).toBe(404);
    expect(after.json().error.code).toBe("UNKNOWN_OPERATION");
    await app.close();
  }, 60_000);

  it("picks the highest version as latest, not the last one installed", async () => {
    const { home, app } = await freshApp();
    const id = await makeTarget(app, "jq");
    const detail = (await app.inject({ method: "GET", url: `/api/targets/${id}` })).json();
    const registry = new FileRegistry(join(home, "registry"));
    for (const version of ["0.10.0", "0.9.0"]) {
      const built = await compilePackage({
        map: detail.capabilityMap,
        report: detail.validation,
        cases: jqProfile.cases,
        outDir: await mkdtemp(join(tmpdir(), "capforge-rel-ver-")),
        name: "jq-capabilities",
        version,
        description: "ordering",
      });
      await registry.install(built.dir);
    }
    expect((await registry.get("jq-capabilities")).manifest.metadata.version).toBe("0.10.0");
    await app.close();
  }, 60_000);
});

describe("sqlite3 works out of the box over REST", () => {
  it("packages a sqlite3 target and queries the seeded demo database through REST", async () => {
    const { app } = await freshApp();
    const id = await makeTarget(app, "sqlite3");
    const p = await app.inject({ method: "POST", url: `/api/targets/${id}/package` });
    expect(p.statusCode).toBe(201);
    expect(p.json().workspace).toBeTypeOf("string");

    const tables = await app.inject({
      method: "POST",
      url: "/api/packages/sqlite3-capabilities/operations/sqlite3.list_tables/invoke",
      payload: { input: { database: "demo.db" } },
    });
    expect(tables.statusCode).toBe(200);
    expect(JSON.stringify(tables.json())).toContain("items");

    const q = await app.inject({
      method: "POST",
      url: "/api/packages/sqlite3-capabilities/operations/sqlite3.query/invoke",
      payload: { input: { database: "demo.db", sql: "SELECT name, qty FROM items ORDER BY id" } },
    });
    expect(q.statusCode).toBe(200);
    // pristine seed data: validation ran its writes against the target's scratch copy, not this database
    expect(q.json().output.results).toEqual([
      { name: "apple", qty: 10 },
      { name: "banana", qty: 5 },
    ]);

    // re-packaging a new version keeps working and keeps the same workspace data
    expect((await app.inject({ method: "POST", url: `/api/targets/${id}/package` })).statusCode).toBe(201);
    const again = await app.inject({
      method: "POST",
      url: "/api/packages/sqlite3-capabilities/operations/sqlite3.query/invoke",
      payload: { input: { database: "demo.db", sql: "SELECT count(*) AS n FROM items" } },
    });
    expect(again.json().output.results).toEqual([{ n: 2 }]);
    await app.close();
  }, 120_000);
});

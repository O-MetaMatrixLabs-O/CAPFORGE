import { describe, expect, it } from "vitest";
import {
  ArgvToken,
  CapabilityMap,
  exportJsonSchemas,
  Operation,
  PackageManifest,
  PermissionClass,
  SPEC_VERSION,
} from "./index.ts";

describe("capability specification", () => {
  it("defines the permission classes, including schema for DDL", () => {
    expect(PermissionClass.options).toEqual([
      "read",
      "write",
      "schema",
      "execute",
      "network",
      "administrative",
      "destructive",
    ]);
  });

  it("rejects argv flags that could smuggle shell syntax", () => {
    expect(() => ArgvToken.parse({ kind: "flag", name: "x", flag: "--a;rm" })).toThrow();
    expect(ArgvToken.parse({ kind: "flag", name: "x", flag: "--sort-keys" })).toBeTruthy();
  });

  it("requires namespaced operation ids", () => {
    const base = Operation.shape.id;
    expect(base.safeParse("jq.eval").success).toBe(true);
    expect(base.safeParse("eval").success).toBe(false);
    expect(base.safeParse("JQ.eval").success).toBe(false);
  });

  it("forbids signatures in v0.1 manifests (signing is Planned)", () => {
    const r = PackageManifest.shape.integrity.safeParse({ algorithm: "sha256", signatures: [{ fake: true }] });
    expect(r.success).toBe(false);
  });

  it("exports JSON Schemas for every core document", () => {
    const schemas = exportJsonSchemas();
    expect(Object.keys(schemas)).toContain("capability-map.schema.json");
    expect(JSON.stringify(schemas["capability-map.schema.json"])).toContain(SPEC_VERSION);
  });

  it("rejects a capability map with the wrong spec version", () => {
    expect(CapabilityMap.shape.specVersion.safeParse("9.9.9").success).toBe(false);
  });
});

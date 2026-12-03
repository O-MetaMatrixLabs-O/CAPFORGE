import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "./app.ts";

type App = Awaited<ReturnType<typeof buildApp>>;
let app: App;
beforeAll(async () => {
  app = await buildApp({ home: await mkdtemp(join(tmpdir(), "capforge-err-")), restAllowedPermissions: ["read"] });
});
afterAll(async () => {
  await app.close();
});

const url = "/api/packages/nope/operations/x.y/invoke";

describe("client errors are client errors, with stable codes", () => {
  it("malformed JSON -> 400 INVALID_JSON", async () => {
    const r = await app.inject({
      method: "POST",
      url,
      headers: { "content-type": "application/json" },
      payload: "{not json",
    });
    expect(r.statusCode).toBe(400);
    expect(r.json().error.code).toBe("INVALID_JSON");
    expect(r.json().error.message).not.toMatch(/internal error/i);
  });

  it("empty body with a JSON content type -> 400 INVALID_JSON", async () => {
    const r = await app.inject({ method: "POST", url, headers: { "content-type": "application/json" }, payload: "" });
    expect(r.statusCode).toBe(400);
    expect(r.json().error.code).toBe("INVALID_JSON");
  });

  it("wrong content type -> 415 UNSUPPORTED_MEDIA_TYPE", async () => {
    const r = await app.inject({ method: "POST", url, headers: { "content-type": "text/plain" }, payload: "hello" });
    expect(r.statusCode).toBe(415);
    expect(r.json().error.code).toBe("UNSUPPORTED_MEDIA_TYPE");
  });

  it("other content types (xml, form) -> 415 too", async () => {
    for (const type of ["application/xml", "application/x-www-form-urlencoded"]) {
      const r = await app.inject({ method: "POST", url, headers: { "content-type": type }, payload: "a=b" });
      expect(r.statusCode, type).toBe(415);
      expect(r.json().error.code).toBe("UNSUPPORTED_MEDIA_TYPE");
    }
  });

  it("oversized body -> 413 BODY_TOO_LARGE", async () => {
    const big = JSON.stringify({ input: { sql: "x".repeat(1024 * 1024 + 10) } });
    const r = await app.inject({ method: "POST", url, headers: { "content-type": "application/json" }, payload: big });
    expect(r.statusCode).toBe(413);
    expect(r.json().error.code).toBe("BODY_TOO_LARGE");
  });

  it("unknown route -> 404 NOT_FOUND in the same error shape", async () => {
    const r = await app.inject({ method: "GET", url: "/api/nope" });
    expect(r.statusCode).toBe(404);
    expect(r.json().error.code).toBe("NOT_FOUND");
  });

  it("schema violations still -> 400 INVALID_REQUEST", async () => {
    const r = await app.inject({ method: "POST", url: "/api/targets", payload: {} });
    expect(r.statusCode).toBe(400);
    expect(r.json().error.code).toBe("INVALID_REQUEST");
  });

  it("unknown package -> 404 REGISTRY_NOT_FOUND (not INTERNAL)", async () => {
    const r = await app.inject({ method: "POST", url, payload: { input: {} } });
    expect(r.statusCode).toBe(404);
    expect(r.json().error.code).toBe("REGISTRY_NOT_FOUND");
  });
});

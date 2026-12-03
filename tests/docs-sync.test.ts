import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { renderSchemas, renderStatusMarkdown } from "../scripts/render-docs.ts";

const ROOT = resolve(import.meta.dirname, "..");

describe("generated documentation is in sync (run: node scripts/render-docs.ts)", () => {
  it("IMPLEMENTATION_STATUS.md matches implementation-status.json", async () => {
    expect(await readFile(join(ROOT, "docs/IMPLEMENTATION_STATUS.md"), "utf8")).toBe(await renderStatusMarkdown());
  });

  it("published JSON Schemas match the Zod source", async () => {
    for (const [name, text] of Object.entries(renderSchemas())) {
      expect(await readFile(join(ROOT, "specs/capability-specification/schemas", name), "utf8")).toBe(text);
    }
  });

  it("every status uses the legend vocabulary", async () => {
    const doc = JSON.parse(await readFile(join(ROOT, "docs/implementation-status.json"), "utf8"));
    for (const item of doc.items) expect(Object.keys(doc.legend)).toContain(item.status);
  });
});

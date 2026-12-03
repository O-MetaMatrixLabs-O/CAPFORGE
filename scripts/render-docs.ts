/**
 * Regenerates derived documentation from its single source of truth:
 *   docs/implementation-status.json          -> docs/IMPLEMENTATION_STATUS.md
 *   @capforge/capability-spec Zod schemas    -> specs/capability-specification/schemas/*.json
 * `tests/docs-sync.test.ts` fails if the committed files are stale.  Run: node scripts/render-docs.ts
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { exportJsonSchemas } from "@capforge/capability-spec";

const ROOT = resolve(import.meta.dirname, "..");

export async function renderStatusMarkdown(): Promise<string> {
  const doc = JSON.parse(await readFile(join(ROOT, "docs/implementation-status.json"), "utf8")) as {
    updated: string;
    legend: Record<string, string>;
    items: { area: string; feature: string; status: string; where: string }[];
  };
  const lines = [
    "# Implementation Status Matrix",
    "",
    "<!-- GENERATED from docs/implementation-status.json by scripts/render-docs.ts. Do not edit by hand. -->",
    "",
    `Last updated: ${doc.updated}. The same data is served live at \`GET /api/status\` and shown in the Forge dashboard.`,
    "",
    "## Legend",
    "",
    "| Status | Meaning |",
    "| --- | --- |",
    ...Object.entries(doc.legend).map(([k, v]) => `| ${k} | ${v} |`),
    "",
    "## Matrix",
    "",
    "| Area | Feature | Status | Where |",
    "| --- | --- | --- | --- |",
    ...doc.items.map((i) => `| ${i.area} | ${i.feature} | **${i.status}** | ${i.where ? `\`${i.where}\`` : "—"} |`),
    "",
  ];
  return lines.join("\n");
}

export function renderSchemas(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(exportJsonSchemas()).map(([name, schema]) => [name, `${JSON.stringify(schema, null, 2)}\n`]),
  );
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  await writeFile(join(ROOT, "docs/IMPLEMENTATION_STATUS.md"), await renderStatusMarkdown());
  const dir = join(ROOT, "specs/capability-specification/schemas");
  await mkdir(dir, { recursive: true });
  for (const [name, text] of Object.entries(renderSchemas())) await writeFile(join(dir, name), text);
  console.log("rendered docs/IMPLEMENTATION_STATUS.md and specs/capability-specification/schemas/");
}

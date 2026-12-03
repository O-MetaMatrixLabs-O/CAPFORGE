/**
 * Print the vitest coverage summary (coverage/coverage-summary.json) as markdown: totals plus the files with the
 * lowest line coverage. Informational only: there is no coverage threshold yet.
 *   pnpm test:coverage && node scripts/coverage-summary.ts
 */
import { readFileSync } from "node:fs";
import { relative, resolve } from "node:path";

interface Metric {
  total: number;
  covered: number;
  pct: number;
}
type FileSummary = { lines: Metric; statements: Metric; functions: Metric; branches: Metric };

const root = resolve(import.meta.dirname, "..");
const summary = JSON.parse(readFileSync(resolve(root, "coverage/coverage-summary.json"), "utf8")) as Record<
  string,
  FileSummary
>;
const total = summary.total;
if (!total) throw new Error("coverage-summary.json has no total");
const cell = (m: Metric) => `${m.pct}% (${m.covered}/${m.total})`;

const lines = [
  "### Test coverage (v8, informational — no threshold enforced)",
  "",
  "| Statements | Branches | Functions | Lines |",
  "| --- | --- | --- | --- |",
  `| ${cell(total.statements)} | ${cell(total.branches)} | ${cell(total.functions)} | ${cell(total.lines)} |`,
  "",
  "Lowest line coverage:",
  "",
  "| File | Lines | Branches |",
  "| --- | --- | --- |",
];
const files = Object.entries(summary)
  .filter(([k]) => k !== "total")
  .map(([k, v]) => ({ file: relative(root, k), lines: v.lines.pct, branches: v.branches.pct }))
  .sort((a, b) => a.lines - b.lines)
  .slice(0, 8);
for (const f of files) lines.push(`| ${f.file} | ${f.lines}% | ${f.branches}% |`);
lines.push(
  "",
  "Not measured: code that only runs in subprocesses (the `capforge-mcp` stdio bin and the CLI-spawning tests), and the Forge UI.",
);
console.log(lines.join("\n"));

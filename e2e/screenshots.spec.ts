import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "@playwright/test";
import { open } from "./helpers";

/**
 * Real screenshots of the real dashboard (not a test): `CAPFORGE_SCREENSHOTS=<dir> pnpm test:e2e --project=screenshots`.
 * They show a state directory seeded by e2e/seed.ts, not invented data.
 */
const dir = process.env.CAPFORGE_SCREENSHOTS;
test.skip(!dir, "set CAPFORGE_SCREENSHOTS=<dir> to capture screenshots");

const shots: { name: string; base: string; path: string; fullPage?: boolean; before?: "expand" }[] = [
  { name: "forge-overview", base: "http://127.0.0.1:3511", path: "/", fullPage: true },
  { name: "forge-packages", base: "http://127.0.0.1:3511", path: "/packages" },
  {
    name: "forge-package-detail",
    base: "http://127.0.0.1:3511",
    path: "/packages/jq-capabilities",
    fullPage: true,
    before: "expand",
  },
  { name: "forge-activity", base: "http://127.0.0.1:3511", path: "/activity", fullPage: true },
  { name: "forge-status", base: "http://127.0.0.1:3511", path: "/status" },
  { name: "forge-empty", base: "http://127.0.0.1:3512", path: "/", fullPage: true },
  { name: "forge-tampered", base: "http://127.0.0.1:3513", path: "/activity" },
  { name: "forge-api-down", base: "http://127.0.0.1:3514", path: "/" },
];

for (const s of shots) {
  test(`screenshot ${s.name}`, async ({ page }) => {
    const out = resolve(dir as string);
    mkdirSync(out, { recursive: true });
    await open(page, `${s.base}${s.path}`);
    if (s.before === "expand")
      await page.locator("details.op", { hasText: "jq.eval_to_artifact" }).locator("summary").click();
    await page.screenshot({ path: resolve(out, `${s.name}.png`), fullPage: s.fullPage ?? false });
  });
}

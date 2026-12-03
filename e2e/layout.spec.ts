import { expect, test } from "@playwright/test";
import { open, PAGES } from "./helpers";

for (const width of [1280, 1024, 800]) {
  test(`no horizontal page scroll at ${width}px wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 720 });
    for (const path of PAGES) {
      await open(page, path);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `${path} overflows by ${overflow}px`).toBeLessThanOrEqual(0);
    }
  });
}

test("below 980px the sidebar becomes a top bar and content still reads", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await open(page, "/");
  const side = await page.locator(".sidebar").boundingBox();
  const main = await page.locator("main").boundingBox();
  expect(side?.width).toBeGreaterThan(800);
  expect(main?.y).toBeGreaterThanOrEqual((side?.y ?? 0) + (side?.height ?? 0) - 1);
});

import { expect, test } from "@playwright/test";
import { failOnBrowserErrors, open } from "./helpers";

failOnBrowserErrors();

test("a tampered audit log is shown as broken everywhere, never as fine", async ({ page }) => {
  for (const path of ["/activity", "/"]) {
    await open(page, path);
    const banner = page.getByRole("alert").filter({ hasText: "Hash chain broken" });
    await expect(banner, path).toBeVisible();
    await expect(banner).toContainText("rest.jsonl");
    await expect(banner).toContainText("record #");
    await expect(page.getByText("Hash chain verified")).toHaveCount(0);
  }
  await open(page, "/activity");
  await expect(page.locator("#logs")).toContainText("broken");
});

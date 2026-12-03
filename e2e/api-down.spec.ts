import { expect, test } from "@playwright/test";
import { failOnBrowserErrors, open } from "./helpers";

failOnBrowserErrors();

for (const path of ["/", "/packages", "/packages/jq-capabilities", "/activity", "/status"]) {
  test(`${path} explains that the API is down instead of showing fake data`, async ({ page }) => {
    await open(page, path);
    const alert = page.getByRole("alert").first();
    await expect(alert).toContainText("unavailable");
    await expect(alert).toContainText("127.0.0.1:4599");
    await expect(alert.locator(".command")).toContainText("pnpm server");
    await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible(); // the shell still works
    await expect(page.getByText("Hash chain verified")).toHaveCount(0);
  });
}

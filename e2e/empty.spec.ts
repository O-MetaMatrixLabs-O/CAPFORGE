import { expect, test } from "@playwright/test";
import { failOnBrowserErrors, open } from "./helpers";

failOnBrowserErrors();

test("a fresh install tells the user the exact command to run", async ({ page }) => {
  await open(page, "/");
  await expect(page.getByText(/API online/)).toBeVisible();
  const packages = page.locator("#packages");
  await expect(packages.getByText("No packages installed yet.")).toBeVisible();
  await expect(packages.locator(".command")).toContainText(["capforge forge jq", "capforge forge sqlite3"]);
  await expect(page.locator("#activity").getByText("No tool calls recorded yet.")).toBeVisible();
  await expect(page.locator("#activity .chain")).toHaveCount(0); // no banner for an empty log
  await expect(page.getByText("Hash chain verified")).toHaveCount(0); // nothing to verify is not a pass
});

test("Packages and Activity empty states", async ({ page }) => {
  await open(page, "/packages");
  await expect(page.getByText("No packages installed yet.")).toBeVisible();
  await expect(page.locator(".command").first()).toContainText("capforge forge jq");
  await open(page, "/activity");
  await expect(page.getByText("No tool calls recorded yet.").first()).toBeVisible();
  await expect(page.locator(".command").first()).toContainText("capforge");
});

import { expect, test } from "@playwright/test";
import { failOnBrowserErrors, open, PAGES } from "./helpers";

failOnBrowserErrors();

test("Overview shows real health, packages, activity and environment checks", async ({ page }) => {
  await open(page, "/");
  await expect(page.locator("main h1")).toHaveText("Overview");
  await expect(page.getByText(/API online/)).toBeVisible();
  const packages = page.locator("#packages");
  await expect(packages.getByRole("link", { name: "jq-capabilities" })).toBeVisible();
  await expect(packages.locator(".badge", { hasText: "read" })).toBeVisible();
  await expect(packages.locator(".badge", { hasText: "write" })).toBeVisible();
  await expect(packages).toContainText(/\d+\/\d+ cases/);
  const activity = page.locator("#activity");
  await expect(activity.getByText("Hash chain verified")).toBeVisible();
  await expect(activity.getByText("jq.eval", { exact: true }).first()).toBeVisible();
  await expect(page.locator("#environment")).toContainText("Node.js");
  await expect(page.locator("#environment")).toContainText("jq found at");
});

test("it is read-only: no buttons, and every form is a GET", async ({ page }) => {
  for (const path of PAGES) {
    await open(page, path);
    expect(await page.locator("form:not([method='get'])").count(), `${path} has a non-GET form`).toBe(0);
    for (const b of await page.getByRole("button").all()) {
      await expect(b, `${path} has a button`).toHaveAttribute("type", "submit");
      expect(await b.textContent()).toMatch(/^(Search|Apply|Clear)$/);
    }
  }
});

test("sidebar navigates every page; planned modules are collapsed and not links", async ({ page }) => {
  await open(page, "/");
  const nav = page.getByRole("navigation", { name: "Main" });
  for (const [href, heading] of [
    ["/packages", "Packages"],
    ["/activity", "Activity"],
    ["/status", "Status"],
    ["/", "Overview"],
  ] as const) {
    const link = nav.locator(`a[href="${href}"]`);
    await link.click();
    await expect(page.locator("main h1")).toHaveText(heading);
    await expect(link).toHaveAttribute("aria-current", "page");
  }
  const planned = page.locator("details.planned");
  await expect(planned).not.toHaveAttribute("open", "");
  await planned.locator("summary").click();
  await expect(planned.getByText("Target Discovery")).toBeVisible();
  expect(await planned.getByRole("link").count()).toBe(0);
});

test("Packages: list, search and the empty search state", async ({ page }) => {
  await open(page, "/packages");
  const row = page.getByRole("row", { name: /jq-capabilities/ });
  await expect(row).toContainText("v0.1.0");
  await expect(row).toContainText("latest");
  await expect(row).toContainText(/\d+\/\d+ cases/);
  await page.getByLabel("Search packages").fill("eval_to_artifact");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(/q=eval_to_artifact/);
  await expect(page.getByRole("row", { name: /jq-capabilities/ })).toBeVisible();
  await page.getByLabel("Search packages").fill("nothing-matches-this");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByText('No package matches "nothing-matches-this".')).toBeVisible();
});

test("Package detail: operations, permission classes, approvals, validation, pin and integrity", async ({ page }) => {
  await open(page, "/packages/jq-capabilities");
  await expect(page.locator("main h1")).toHaveText("jq-capabilities");
  await expect(page.getByText("Verified", { exact: true }).first()).toBeVisible();
  const pin = page.locator("#pin");
  await expect(pin).toContainText("SHA-256");
  await expect(pin).toContainText(/[0-9a-f]{64}/);
  await expect(pin).toContainText("not signed");
  const gated = page.locator("details.op", { hasText: "jq.eval_to_artifact" });
  await expect(gated).toContainText("write");
  await expect(gated).toContainText("needs approval");
  await expect(page.locator("details.op", { hasText: "jq.version" })).toContainText("no approval");
  await gated.locator("summary").click();
  await expect(gated).toContainText("Input");
  await expect(gated).toContainText("Output");
  await expect(page.locator("#use")).toContainText("capforge mcp-config jq-capabilities");
});

test("Package detail: an unknown package is a clear not-found, not a crash", async ({ page }) => {
  await open(page, "/packages/does-not-exist");
  await expect(page.getByText(/does-not-exist is not installed/)).toBeVisible();
  await expect(page.locator("main")).toContainText("capforge forge");
});

test("Activity: calls with outcome, permission and sandbox, plus filters", async ({ page }) => {
  await open(page, "/activity");
  await expect(page.getByText("Hash chain verified")).toBeVisible();
  const logs = page.locator("#logs");
  await expect(logs).toContainText("rest.jsonl");
  await expect(logs).toContainText("mcp.jsonl");
  await expect(logs).toContainText("not created yet");
  const calls = page.getByRole("region", { name: "Audit records" });
  await expect(calls.getByRole("row")).toHaveCount(5); // header + 4 calls
  await expect(calls).toContainText("denied");
  await expect(calls).toContainText("ok");
  await expect(calls).toContainText(/isolated · bwrap|not isolated/);
  await expect(calls).toContainText("not run"); // refused calls never reached the sandbox

  await page.getByLabel("Outcome").selectOption("denied");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page).toHaveURL(/outcome=denied/);
  await expect(calls.getByRole("row")).toHaveCount(3); // header + 2 refusals
  await page.goto("/activity?permission=write");
  await expect(calls.getByRole("row")).toHaveCount(2);
  await page.goto("/activity?outcome=denied&q=zzz-nothing");
  await expect(page.getByText("No call matches these filters.")).toBeVisible();
  // Unknown filter values from the URL are ignored, not trusted.
  await page.goto("/activity?outcome=%3Cscript%3E&permission=bogus");
  await expect(calls.getByRole("row")).toHaveCount(5);
});

test("Status separates what is real from what is planned", async ({ page }) => {
  await open(page, "/status");
  const modules = page.locator("#modules");
  await expect(modules).toContainText("Overview");
  await expect(modules).toContainText("Target Discovery");
  await expect(page.locator("#matrix")).toContainText("Verified");
  await expect(page.locator("#matrix")).toContainText("Planned");
});

test("security headers, per-request CSP nonce and favicon", async ({ page, request }) => {
  const a = await request.get("/");
  const b = await request.get("/");
  const csp = a.headers()["content-security-policy"] ?? "";
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).toContain("'strict-dynamic'");
  expect(csp).not.toContain("'unsafe-eval'");
  expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  const nonce = (h: string) => /'nonce-([^']+)'/.exec(h)?.[1];
  expect(nonce(csp)).toBeTruthy();
  expect(nonce(csp)).not.toBe(nonce(b.headers()["content-security-policy"] ?? ""));
  const h = a.headers();
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["referrer-policy"]).toBe("no-referrer");
  expect(h["x-powered-by"]).toBeUndefined();
  const icon = await request.get("/icon.svg");
  expect(icon.status()).toBe(200);
  expect(icon.headers()["content-type"]).toContain("image/svg+xml");
  await open(page, "/");
  await expect(page.locator("link[rel='icon']")).toHaveAttribute("href", /icon\.svg/);
});

test("keyboard: the skip link is first and focus is always visible", async ({ page }) => {
  await open(page, "/");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main")).toBeFocused();
  await page.keyboard.press("Tab");
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement as Element).outlineStyle);
  expect(outline).not.toBe("none");
});

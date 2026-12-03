import { expect, type Page, test } from "@playwright/test";

/** Collects browser console errors and page errors (a CSP violation shows up as a console error). */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(String(e)));
  return errors;
}

/** Streaming pages show a skeleton first; wait until the real content has replaced it. */
export async function open(page: Page, path: string) {
  const res = await page.goto(path);
  await page.locator("[aria-busy='true']").waitFor({ state: "detached" });
  await expect(page.locator("main h1")).toBeVisible();
  return res;
}

export const PAGES = ["/", "/packages", "/packages/jq-capabilities", "/activity", "/status"] as const;

/** Registers an afterEach that fails the test if the browser logged an error. */
export function failOnBrowserErrors() {
  let errors: string[] = [];
  test.beforeEach(({ page }) => {
    errors = watchErrors(page);
  });
  test.afterEach(() => {
    expect(errors, "browser console / page errors").toEqual([]);
  });
}

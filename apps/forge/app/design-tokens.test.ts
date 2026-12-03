import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** WCAG 2.x contrast of the actual CSS tokens, so a palette edit cannot silently break readability. */
const css = readFileSync(new URL("./globals.css", import.meta.url), "utf8");
const token = (name: string): string => {
  const m = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css);
  if (!m?.[1]) throw new Error(`token --${name} is not a #rrggbb colour`);
  return m[1];
};
const rgb = (hex: string): [number, number, number] =>
  [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const lum = (hex: string): number => {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string): number => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

describe("design tokens", () => {
  const surfaces = ["bg", "surface", "surface-2"];
  it.each(["text", "muted", "accent", "ok", "warn", "bad", "info"])("--%s is AA-readable on every surface", (fg) => {
    for (const bg of surfaces) expect(contrast(token(fg), token(bg))).toBeGreaterThanOrEqual(4.5);
  });
  it("body text is comfortably above AA", () => {
    expect(contrast(token("text"), token("bg"))).toBeGreaterThan(12);
  });
  it("the focus ring colour is visible against the page (3:1)", () => {
    expect(contrast(token("accent"), token("bg"))).toBeGreaterThanOrEqual(3);
  });
});

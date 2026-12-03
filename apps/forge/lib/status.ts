import type { StatusDoc } from "./types";

export const STATUS_ORDER = [
  "Verified",
  "Tested",
  "Implemented",
  "In development",
  "In research",
  "Planned",
  "Deferred",
  "Unsupported",
] as const;

export function statusCounts(doc: StatusDoc): { status: string; n: number }[] {
  return STATUS_ORDER.map((status) => ({ status, n: doc.items.filter((i) => i.status === status).length })).filter(
    (c) => c.n > 0,
  );
}

export function groupByArea(doc: StatusDoc): { area: string; items: StatusDoc["items"] }[] {
  const areas = [...new Set(doc.items.map((i) => i.area))];
  return areas.map((area) => ({ area, items: doc.items.filter((i) => i.area === area) }));
}

export function pillClass(status: string): string {
  return `pill pill-${status.toLowerCase().replace(/\s+/g, "-")}`;
}

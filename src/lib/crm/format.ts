import { format, parseISO } from "date-fns";

export const formatINR = (n: number) => "₹" + n.toLocaleString("en-IN");

export function formatDate(iso: string, pattern = "d MMM yyyy") {
  if (!iso) return "—";
  try {
    return format(parseISO(iso), pattern);
  } catch {
    return "—";
  }
}

/**
 * Travel dates as "12 Apr 2026 – 16 Apr 2026", collapsing a single-day trip. A
 * missing or unparseable end is skipped, and `fallback` is used when neither parses
 * (so a booking with no dates still prints something sensible).
 */
export function formatDateRange(start: string, end: string, fallback = "Dates not set") {
  const from = formatDate(start);
  const to = formatDate(end);
  const hasFrom = from !== "—";
  const hasTo = to !== "—";
  if (hasFrom && hasTo) return from === to ? from : `${from} – ${to}`;
  if (hasFrom) return from;
  if (hasTo) return to;
  return fallback;
}

export const slugify = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

export const uid = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const nowIso = () => new Date().toISOString();

export function fileNameOf(url: string) {
  const last = url.split("/").pop() ?? url;
  return last.split("?")[0] ?? last;
}

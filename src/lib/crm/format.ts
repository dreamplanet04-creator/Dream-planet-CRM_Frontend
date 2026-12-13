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

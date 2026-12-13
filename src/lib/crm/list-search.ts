import { z } from "zod";

/** Shared URL state for every list screen: search text, filters, sort and page. */
export const listSearchSchema = z.object({
  q: z.string().optional(),
  status: z.string().optional(),
  type: z.string().optional(),
  dest: z.string().optional(),
  cat: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  sort: z.string().optional(),
  view: z.string().optional(),
  page: z.number().optional(),
});

export type ListSearch = z.infer<typeof listSearchSchema>;

export const PAGE_SIZE = 8;

export function paginate<T>(rows: T[], page: number | undefined, size = PAGE_SIZE) {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(Math.max(1, page ?? 1), pages);
  return { rows: rows.slice((current - 1) * size, current * size), pages, current, total: rows.length };
}

/** Sort keys look like "name" or "-name" (descending). */
export function sortRows<T>(rows: T[], sort: string | undefined, get: (row: T, key: string) => string | number) {
  if (!sort) return rows;
  const desc = sort.startsWith("-");
  const key = desc ? sort.slice(1) : sort;
  return [...rows].sort((a, b) => {
    const x = get(a, key);
    const y = get(b, key);
    const cmp = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
    return desc ? -cmp : cmp;
  });
}

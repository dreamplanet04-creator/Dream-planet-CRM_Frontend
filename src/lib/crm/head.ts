/** Per-route head for CRM screens: an admin tool, so never indexed. */
export function crmHead(title: string, description: string) {
  const full = `${title} · Dream Planet CRM`;
  return {
    meta: [
      { title: full },
      { name: "description", content: description },
      { name: "robots", content: "noindex, nofollow" },
      { property: "og:title", content: full },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  };
}

export function mergeSearch<T extends Record<string, unknown>>(prev: T, patch: Partial<T>): T {
  const next: Record<string, unknown> = { ...prev, ...patch };
  // Changing a filter returns to the first page unless the change is the page itself.
  if (!("page" in patch)) delete next["page"];
  for (const key of Object.keys(next)) {
    if (next[key] === undefined || next[key] === "") delete next[key];
  }
  return next as T;
}

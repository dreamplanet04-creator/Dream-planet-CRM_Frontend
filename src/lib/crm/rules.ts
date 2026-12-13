import type { City, Db, MediaItem, TravelPackage } from "./types";

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** A slug must be lowercase words joined by hyphens and unique among the other records. */
export function slugError(
  slug: string,
  others: { id: string; slug: string }[],
  selfId: string | null,
): string | null {
  if (!slug.trim()) return "Slug is required.";
  if (!SLUG_PATTERN.test(slug)) return "Use lowercase letters, numbers and hyphens only.";
  if (others.some((o) => o.slug === slug && o.id !== selfId)) return "This slug is already in use.";
  return null;
}

export const packagesForDestination = (packages: TravelPackage[], destinationId: string) =>
  packages.filter((p) => p.destinationId === destinationId);

export const packagesForCity = (packages: TravelPackage[], cityId: string) =>
  packages.filter((p) => p.departureCityIds.includes(cityId));

/** Deleting a city also removes it from every package that departs from it. */
export function removeCity(db: Db, cityId: string): Db {
  return {
    ...db,
    cities: db.cities.filter((c: City) => c.id !== cityId),
    packages: db.packages.map((p) =>
      p.departureCityIds.includes(cityId)
        ? { ...p, departureCityIds: p.departureCityIds.filter((id) => id !== cityId) }
        : p,
    ),
  };
}

/** Where an image is used across the CRM's content, as human-readable labels. */
export function mediaUsage(db: Db, item: MediaItem): string[] {
  const url = item.url;
  const out: string[] = [];
  for (const d of db.destinations) if (d.image === url) out.push(`Destination · ${d.name}`);
  for (const p of db.packages) {
    if (p.image === url) out.push(`Package · ${p.title} (main image)`);
    else if (p.gallery.includes(url)) out.push(`Package · ${p.title} (gallery)`);
  }
  for (const c of db.cities) if (c.image === url) out.push(`Departure city · ${c.name}`);
  for (const page of db.pages) {
    const used = page.sections.some((s) =>
      s.fields.some((f) =>
        f.type === "image" ? f.value === url : f.type === "images" ? f.value.includes(url) : false,
      ),
    );
    if (used) out.push(`${page.kind === "experience" ? "Experience" : "Page"} · ${page.name}`);
  }
  for (const r of db.reviews) if (r.images.includes(url)) out.push(`Review · ${r.name}`);
  if (db.settings.seo.image === url) out.push("Settings · Social sharing image");
  return out;
}

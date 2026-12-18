import type { City, Db, TravelPackage } from "./types";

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



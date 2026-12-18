import { beforeEach, describe, expect, it, vi } from "vitest";

import { createSeed } from "@/lib/crm/seed";
import { rawReviews, siteMedia } from "@/lib/crm/seed-catalog";
import type { Db } from "@/lib/crm/types";

const KEY = "dream-planet-crm:v1";
const R2_URL = /^https:\/\/pub-[a-z0-9]+\.r2\.dev\/media\/site\//;

/** Fresh module graph so the store's in-memory cache never leaks between tests. */
async function loadStore() {
  vi.resetModules();
  return import("@/lib/crm/store");
}

function storedJson(): string {
  return localStorage.getItem(KEY) ?? "";
}

/** A save from before the R2-only cleanup: image URLs, data URLs and paths in storage. */
function legacySave(): Db {
  const seed = createSeed();
  return {
    ...seed,
    destinations: seed.destinations.map((d, i) => ({
      ...d,
      image: i === 0 ? "data:image/png;base64,iVBORw0KGgo=" : "https://legacy-cdn.invalid/dest.jpg",
    })),
    packages: seed.packages.map((p) => ({
      ...p,
      image: "file:///C:/Users/demo/pictures/pkg.jpg",
      gallery: ["data:image/jpeg;base64,AAAA", "/assets/hero.png"],
    })),
    cities: seed.cities.map((c) => ({ ...c, image: "C:\\images\\city.webp" })),
    reviews: seed.reviews.map((r) => ({ ...r, images: ["data:image/jpeg;base64,BBBB"] })),
    settings: {
      ...seed.settings,
      seo: { ...seed.settings.seo, image: "data:image/png;base64,CCCC" },
    },
  };
}

beforeEach(() => {
  localStorage.clear();
});

describe("R2-only demo persistence", () => {
  it("keeps the demo seed free of image values", () => {
    const seed = createSeed();

    expect(seed.destinations.every((d) => d.image === "")).toBe(true);
    expect(seed.packages.every((p) => p.image === "" && p.gallery.length === 0)).toBe(true);
    expect(seed.cities.every((c) => c.image === "")).toBe(true);
    expect(seed.reviews.every((r) => r.images.length === 0)).toBe(true);
    expect(seed.settings.seo.image).toBe("");
  });

  it("serves demo images from the verified R2 catalogue", async () => {
    const { readDb } = await loadStore();
    const db = readDb();

    expect(Object.values(siteMedia).every((url) => R2_URL.test(url))).toBe(true);
    expect(db.destinations.find((d) => d.slug === "kashmir")?.image).toBe(siteMedia["kashmir"]);
    expect(db.destinations.every((d) => R2_URL.test(d.image))).toBe(true);
    expect(db.packages.every((p) => R2_URL.test(p.image))).toBe(true);
    expect(db.packages.every((p) => p.gallery.every((url) => R2_URL.test(url)))).toBe(true);
    expect(db.cities.every((c) => R2_URL.test(c.image))).toBe(true);

    const withPhotos = rawReviews.find((r) => r.images.length > 0);
    expect(withPhotos).toBeDefined();
    expect(db.reviews.find((r) => r.id === withPhotos?.id)?.images).toHaveLength(
      withPhotos?.images.length ?? 0,
    );
    expect(db.reviews.every((r) => r.images.every((url) => R2_URL.test(url)))).toBe(true);
  });

  it("writes no image values to localStorage when demo data changes", async () => {
    const { readDb, saveDb } = await loadStore();
    const before = readDb();
    expect(before.destinations[0]?.image).toMatch(R2_URL);

    const saved = saveDb(
      (db) => ({ ...db, enquiries: db.enquiries.slice(0, 1) }),
      "Enquiry deleted",
    );
    expect(saved).toBe(true);

    const raw = storedJson();
    expect(raw).not.toContain("http://");
    expect(raw).not.toContain("https://");
    expect(raw).not.toContain("data:image");
    expect(raw).not.toContain("base64");
    expect(raw).not.toContain("file://");
    expect(raw).not.toContain("/media/site/");

    const stored = JSON.parse(raw) as Db;
    expect(stored.destinations.every((d) => d.image === "")).toBe(true);
    expect(stored.packages.every((p) => p.image === "" && p.gallery.length === 0)).toBe(true);
    expect(stored.cities.every((c) => c.image === "")).toBe(true);
    expect(stored.reviews.every((r) => r.images.length === 0)).toBe(true);
    expect(stored.settings.seo.image).toBe("");

    // Non-image demo state is still persisted and the session keeps its R2 images.
    expect(stored.enquiries).toHaveLength(1);
    expect(stored.settings.business.name).toBe("Dream Planet Travel Agency");
    expect(stored.destinations).toHaveLength(before.destinations.length);
    expect(readDb().destinations[0]?.image).toMatch(R2_URL);
  });

  it("strips image values a demo edit tries to store", async () => {
    const { saveDb } = await loadStore();

    saveDb(
      (db) => ({
        ...db,
        destinations: db.destinations.map((d, i) =>
          i === 0 ? { ...d, image: "data:image/png;base64,AAAA" } : d,
        ),
        packages: db.packages.map((p, i) =>
          i === 0 ? { ...p, gallery: ["/images/local.png"] } : p,
        ),
      }),
      "Destination updated",
    );

    const raw = storedJson();
    expect(raw).not.toContain("data:image");
    expect(raw).not.toContain("/images/local.png");
    const stored = JSON.parse(raw) as Db;
    expect(stored.destinations.every((d) => d.image === "")).toBe(true);
    expect(stored.packages.every((p) => p.gallery.length === 0)).toBe(true);
  });

  it("rewrites legacy saves without image data and never renders stored images", async () => {
    const legacy = legacySave();
    const template = legacy.destinations[0]!;
    legacy.destinations.push({
      ...template,
      id: "custom-place",
      slug: "custom-place",
      name: "Custom Place",
      image: "data:image/png;base64,ZZZZ",
    });
    const packageTemplate = legacy.packages[0]!;
    legacy.packages.push({
      ...packageTemplate,
      id: "custom-package",
      slug: "custom-package",
      title: "Custom Package",
      image: "/images/local.png",
      gallery: ["/images/local.png"],
    });
    localStorage.setItem(KEY, JSON.stringify(legacy));
    expect(storedJson()).toContain("data:image");

    const { readDb } = await loadStore();
    const db = readDb();

    // Known demo records get their verified R2 URL, never the stored value.
    expect(db.destinations.find((d) => d.slug === "kashmir")?.image).toBe(siteMedia["kashmir"]);
    expect(db.packages[0]?.image).toBe(siteMedia["dubai"]);
    // Records outside the R2 catalogue keep an empty image so the UI shows a placeholder.
    expect(db.destinations.find((d) => d.slug === "custom-place")?.image).toBe("");
    expect(db.packages.find((p) => p.slug === "custom-package")).toMatchObject({
      image: "",
      gallery: [],
    });
    expect(db.reviews.every((r) => r.images.every((url) => R2_URL.test(url)))).toBe(true);

    // Legacy image data is rewritten out of browser storage on read.
    const raw = storedJson();
    expect(raw).not.toContain("data:image");
    expect(raw).not.toContain("file://");
    expect(raw).not.toContain("legacy-cdn.invalid");
    expect(raw).not.toContain("/assets/hero.png");
    expect(raw).not.toContain("/images/local.png");
    expect(raw).not.toContain("C:\\\\images");
    expect(raw).not.toContain("https://");

    // Non-image fields survive the migration.
    expect(db.destinations.find((d) => d.slug === "custom-place")?.name).toBe("Custom Place");
    expect(db.settings.business.name).toBe("Dream Planet Travel Agency");
  });

  it("drops legacy base64 PDF data and keeps only valid R2 PDF references", async () => {
    const legacy = legacySave();
    const template = legacy.destinations[0]!;
    legacy.destinations[0] = {
      ...template,
      // Legacy demo saves stored the whole PDF as a data URL (bypassing the type).
      itineraryPdf: {
        name: "itinerary.pdf",
        dataUrl: "data:application/pdf;base64,JVBERi0xLjQ=",
      } as unknown as NonNullable<typeof template.itineraryPdf>,
    };
    legacy.destinations[1] = {
      ...legacy.destinations[1]!,
      itineraryPdf: {
        mediaKey: "itineraries-kashmir-days-1a2b3c4d",
        name: "kashmir-days.pdf",
        url: "https://pub-4bf089719978483b869dc61d61c00e91.r2.dev/media/pdfs/itineraries/kashmir-days.pdf",
      },
    };
    localStorage.setItem(KEY, JSON.stringify(legacy));
    expect(storedJson()).toContain("data:application/pdf");

    const { readDb } = await loadStore();
    const db = readDb();

    expect(db.destinations[0]?.itineraryPdf).toBeNull();
    expect(db.destinations[1]?.itineraryPdf).toEqual({
      mediaKey: "itineraries-kashmir-days-1a2b3c4d",
      name: "kashmir-days.pdf",
      url: "",
    });

    const raw = storedJson();
    expect(raw).not.toContain("data:application/pdf");
    expect(raw).not.toContain("base64");
    expect(raw).not.toContain("dataUrl");
    expect(raw).not.toContain("https://");
    expect(raw).toContain("itineraries-kashmir-days-1a2b3c4d");
  });

  it("never writes PDF file data when demo data changes", async () => {
    const { saveDb } = await loadStore();

    saveDb(
      (db) => ({
        ...db,
        destinations: db.destinations.map((d, i) =>
          i === 0
            ? {
                ...d,
                itineraryPdf: {
                  mediaKey: "data:application/pdf;base64,AAAA",
                  name: "evil.pdf",
                  url: "https://legacy.invalid/evil.pdf",
                },
              }
            : d,
        ),
      }),
      "Destination updated",
    );

    const raw = storedJson();
    expect(raw).not.toContain("data:application/pdf");
    expect(raw).not.toContain("base64");
    expect(raw).not.toContain("legacy.invalid");
    const stored = JSON.parse(raw) as Db;
    expect(stored.destinations.every((d) => d.itineraryPdf === null)).toBe(true);
  });

  it("keeps every browser-storage entry free of file contents", async () => {
    const { readDb, saveDb } = await loadStore();
    readDb();
    saveDb((db) => ({ ...db, enquiries: db.enquiries.slice(0, 1) }), "Enquiry deleted");

    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      const value = localStorage.getItem(key ?? "") ?? "";
      expect(value).not.toMatch(/data:(image|application\/pdf)/i);
      expect(value).not.toMatch(/base64/i);
      expect(value).not.toMatch(/blob:/i);
      expect(value).not.toMatch(/file:\/\//i);
    }
  });

  it("reloads demo images from R2 after edits are saved", async () => {
    const first = await loadStore();
    first.saveDb(
      (db) => ({
        ...db,
        destinations: db.destinations.map((d) =>
          d.slug === "kashmir" ? { ...d, description: "Updated blurb" } : d,
        ),
      }),
      "Destination updated",
    );

    const second = await loadStore();
    const kashmir = second.readDb().destinations.find((d) => d.slug === "kashmir");
    expect(kashmir?.description).toBe("Updated blurb");
    expect(kashmir?.image).toBe(siteMedia["kashmir"]);
  });
});

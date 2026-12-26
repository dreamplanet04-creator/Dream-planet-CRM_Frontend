import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  useCitiesCatalog,
  useDestinationsCatalog,
  useEnquiriesCatalog,
  useFormSettingsCatalog,
  usePackagesCatalog,
  usePaymentsCatalog,
  useSettingsCatalog,
} from "@/lib/crm/catalog";
import { createSeed } from "@/lib/crm/seed";
import type { City, Destination, Enquiry, TravelPackage } from "@/lib/crm/types";

// The test run has no VITE_FIREBASE_* env, so the catalog hooks stay in their
// demo/local mode and never touch the network. These tests pin that contract:
// reads come from the seed data and writes round-trip through the local store.
describe("catalog hooks (demo mode)", () => {
  it("serves destination seed data without loading or API errors", () => {
    const { result } = renderHook(() => useDestinationsCatalog());

    expect(result.current.usingApi).toBe(false);
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.items.length).toBeGreaterThan(0);
  });

  it("creates, publishes, renames and deletes a destination", async () => {
    const { result } = renderHook(() => useDestinationsCatalog());
    const template = result.current.items[0]!;
    const draft: Destination = {
      ...template,
      id: "",
      slug: "test-destination",
      name: "Test Destination",
      status: "draft",
    };

    await act(async () => {
      await result.current.create(draft);
    });
    const created = result.current.items.find((d) => d.slug === "test-destination");
    expect(created?.id).toBeTruthy();
    expect(created?.status).toBe("draft");

    await act(async () => {
      await result.current.setPublished("test-destination", true);
    });
    const published = result.current.items.find((d) => d.slug === "test-destination");
    expect(published?.status).toBe("published");

    await act(async () => {
      await result.current.update("test-destination", {
        ...published!,
        slug: "test-destination-renamed",
        name: "Renamed Destination",
      });
    });
    expect(result.current.items.some((d) => d.slug === "test-destination-renamed")).toBe(true);
    expect(result.current.items.some((d) => d.slug === "test-destination")).toBe(false);

    await act(async () => {
      await result.current.remove("test-destination-renamed");
    });
    expect(result.current.items.some((d) => d.slug === "test-destination-renamed")).toBe(false);
  });

  it("creates, renames and deletes a package", async () => {
    const { result } = renderHook(() => usePackagesCatalog());
    const template = result.current.items[0]!;
    const draft: TravelPackage = {
      ...template,
      id: "",
      slug: "test-package",
      title: "Test Package",
    };

    await act(async () => {
      await result.current.create(draft);
    });
    const created = result.current.items.find((p) => p.slug === "test-package");
    expect(created?.id).toBeTruthy();
    expect(created?.id).not.toBe(template.id);

    await act(async () => {
      await result.current.update({ ...created!, title: "Renamed Package" });
    });
    const renamed = result.current.items.find((p) => p.id === created!.id);
    expect(renamed?.title).toBe("Renamed Package");

    await act(async () => {
      await result.current.remove(created!.id);
    });
    expect(result.current.items.some((p) => p.id === created!.id)).toBe(false);
  });

  it("activates and deletes a departure city by slug", async () => {
    const { result } = renderHook(() => useCitiesCatalog());
    const template = result.current.items[0]!;
    const draft: City = {
      ...template,
      id: "",
      slug: "test-city",
      name: "Test City",
      code: "TST",
      active: false,
    };

    await act(async () => {
      await result.current.create(draft);
    });
    const created = result.current.items.find((c) => c.slug === "test-city");
    expect(created?.id).toBeTruthy();
    expect(created?.active).toBe(false);

    await act(async () => {
      await result.current.setActive("test-city", true);
    });
    expect(result.current.items.find((c) => c.slug === "test-city")?.active).toBe(true);

    await act(async () => {
      await result.current.remove("test-city");
    });
    expect(result.current.items.some((c) => c.slug === "test-city")).toBe(false);
  });

  it("creates, updates, re-statuses and deletes an enquiry", async () => {
    const { result } = renderHook(() => useEnquiriesCatalog());
    expect(result.current.usingApi).toBe(false);
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.items.length).toBeGreaterThan(0);

    const template = result.current.items[0]!;
    const draft: Enquiry = {
      ...template,
      id: "",
      sample: false,
      type: "Custom trip",
      name: "Test Traveller",
      phone: "+91 90000 00000",
      status: "New",
      notes: [],
      followUpDate: "",
    };

    await act(async () => {
      await result.current.create(draft);
    });
    const created = result.current.items.find((e) => e.name === "Test Traveller");
    expect(created?.id).toBeTruthy();
    expect(created?.status).toBe("New");

    await act(async () => {
      await result.current.update({ ...created!, message: "Updated message" });
    });
    expect(result.current.items.find((e) => e.id === created!.id)?.message).toBe("Updated message");

    await act(async () => {
      await result.current.setStatus(created!.id, "Converted");
    });
    expect(result.current.items.find((e) => e.id === created!.id)?.status).toBe("Converted");

    await act(async () => {
      await result.current.remove(created!.id);
    });
    expect(result.current.items.some((e) => e.id === created!.id)).toBe(false);
  });

  it("updates, deactivates, creates and restores form settings", async () => {
    const { result } = renderHook(() => useFormSettingsCatalog());
    expect(result.current.usingApi).toBe(false);
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.items.length).toBeGreaterThan(0);

    const general = result.current.items.find((form) => form.id === "general")!;
    expect(general.active).toBe(true);

    await act(async () => {
      await result.current.update({
        ...general,
        heading: "Plan with us",
        active: false,
        fields: general.fields.map((field) =>
          field.key === "name" ? { ...field, label: "Full name" } : field,
        ),
      });
    });
    const updated = result.current.items.find((form) => form.id === "general");
    expect(updated?.heading).toBe("Plan with us");
    expect(updated?.active).toBe(false);
    expect(updated?.fields.find((field) => field.key === "name")?.label).toBe("Full name");

    await act(async () => {
      await result.current.restoreDefaults(createSeed().forms);
    });
    const restored = result.current.items.find((form) => form.id === "general");
    expect(restored?.heading).not.toBe("Plan with us");
    expect(restored?.active).toBe(true);
    expect(restored?.fields.find((field) => field.key === "name")?.label).toBe("Name");

    await act(async () => {
      await result.current.create({
        ...restored!,
        id: "custom-form",
        name: "Custom form",
        fields: restored!.fields.slice(0, 1),
      });
    });
    expect(result.current.items.some((form) => form.id === "custom-form")).toBe(true);
  });

  it("records, edits and removes demo receipts against a seeded sale", async () => {
    const { result } = renderHook(() => usePaymentsCatalog());
    expect(result.current.usingApi).toBe(false);
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.items.length).toBeGreaterThan(0);

    // The seeded receipt for this customer already counts the advance as received.
    await act(async () => {
      await result.current.create({
        saleId: "SALE-001",
        amount: 85000,
        method: "UPI",
        paymentDate: "2027-01-02",
        reference: "UTR-DEMO-1",
        notes: "  Second instalment  ",
      });
    });
    const seeded = () => result.current.items.find((item) => item.phone === "+91 90000 00006");
    const row = seeded()!;
    expect(row.id).toBe("PAY-001");
    expect(row.amountPaid).toBe(185000);
    expect(row.remainingAmount).toBe(100000);
    expect(row.status).toBe("Partially Paid");
    expect(row.history).toHaveLength(2);
    // The newest receipt heads the row and its notes are trimmed.
    expect(row.paymentDate).toBe("2027-01-02");
    expect(row.method).toBe("UPI");
    expect(row.history[0]).toMatchObject({
      amount: 85000,
      date: "2027-01-02",
      method: "UPI",
      reference: "UTR-DEMO-1",
      notes: "Second instalment",
    });
    const created = row.history[0]!;

    // Editing a receipt excludes its own amount from the outstanding balance.
    await expect(
      result.current.update(created.id, {
        saleId: "SALE-001",
        amount: 200000,
        method: "UPI",
        paymentDate: "2027-01-02",
        reference: "",
        notes: "",
      }),
    ).rejects.toThrow("Payment amount cannot exceed the outstanding balance (185000)");

    await act(async () => {
      await result.current.update(created.id, {
        saleId: "SALE-001",
        amount: 100000,
        method: "Cash",
        paymentDate: "2027-01-02",
        reference: "CASH-1",
        notes: "",
      });
    });
    const edited = seeded()!;
    expect(edited.amountPaid).toBe(200000);
    expect(edited.remainingAmount).toBe(85000);
    expect(edited.history[0]).toMatchObject({ id: created.id, amount: 100000, method: "Cash" });

    // Removing the newest receipt recalculates the balance from the remaining history.
    await act(async () => {
      await result.current.remove(created.id);
    });
    const afterFirstDelete = seeded()!;
    expect(afterFirstDelete.amountPaid).toBe(100000);
    expect(afterFirstDelete.remainingAmount).toBe(185000);
    expect(afterFirstDelete.history).toHaveLength(1);

    // Once nothing is received on record the booking leaves the payments table.
    await act(async () => {
      await result.current.remove("H-001");
    });
    expect(seeded()).toBeUndefined();
  });

  it("reads, saves and restores general settings without touching the network", async () => {
    const { result } = renderHook(() => useSettingsCatalog());
    expect(result.current.usingApi).toBe(false);
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
    const seeded = result.current.settings!;
    expect(seeded.business.name).toBe("Dream Planet Travel Agency");
    expect(seeded.website.headerCtaLink).toBe("/plan");
    // Demo data resolves its SEO image to the demo R2 URL, like a fresh demo load.
    expect(seeded.seo.image).toMatch(/^https:\/\//);

    await act(async () => {
      await result.current.save({
        ...seeded,
        business: { ...seeded.business, name: "Dream Planet" },
        website: { ...seeded.website, popupEnabled: false },
      });
    });
    expect(result.current.settings?.business.name).toBe("Dream Planet");
    expect(result.current.settings?.website.popupEnabled).toBe(false);

    const stored = JSON.parse(window.localStorage.getItem("dream-planet-crm:v1") ?? "{}") as {
      settings?: { business?: { name?: string }; seo?: { image?: string } };
    };
    expect(stored.settings?.business?.name).toBe("Dream Planet");
    // Browser storage never carries R2 image URLs, even for the SEO image.
    expect(stored.settings?.seo?.image).toBe("");

    await act(async () => {
      await result.current.restoreDefaults();
    });
    expect(result.current.settings?.business.name).toBe("Dream Planet Travel Agency");
    expect(result.current.settings?.website.popupEnabled).toBe(true);
    expect(result.current.settings?.seo.image).toMatch(/^https:\/\//);
  });
});

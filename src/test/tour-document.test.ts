import { describe, expect, it, vi } from "vitest";

import {
  buildTourConfirmation,
  createTourConfirmationPdf,
  downloadTourConfirmationPdf,
  TOUR_CONFIRMATION_BRAND,
  tourConfirmationFileName,
} from "@/lib/crm/tour-document";
import type { ConfirmedClient } from "@/lib/crm/types";

const client = (overrides: Partial<ConfirmedClient> = {}): ConfirmedClient => ({
  id: "client-001",
  fullName: "Asha Rao",
  phone: "+91 98765 43210",
  email: "asha@example.test",
  address: "12 Lake View Road",
  travellers: 2,
  emergencyContact: "+91 90000 00000",
  packageId: "kashmir-delight",
  packageName: "Kashmir Delight",
  destination: "Kashmir",
  departureCity: "Mumbai",
  startDate: "2026-04-12",
  endDate: "2026-04-16",
  days: 5,
  nights: 4,
  hotel: "Houseboat",
  transport: "Tempo traveller",
  pickup: "Srinagar airport",
  inclusions: "Houseboat stay\nDaily breakfast",
  exclusions: "Flights",
  specialInstructions: "",
  notes: "",
  totalAmount: 80000,
  advanceReceived: 20000,
  remainingAmount: 60000,
  paymentStatus: "Partially Paid",
  documents: [],
  ...overrides,
});

describe("tour confirmation model", () => {
  it("puts the booking reference, tour summary and travel dates in the header", () => {
    const model = buildTourConfirmation(client());
    expect(model.brand).toBe(TOUR_CONFIRMATION_BRAND);
    expect(model.title).toBe("Tour Confirmation");
    expect(model.reference).toBe("client-001");
    expect(model.customerName).toBe("Asha Rao");
    expect(model.summary).toBe("Kashmir Delight · 5 Days / 4 Nights");
    expect(model.travelDates).toBe("12 Apr 2026 – 16 Apr 2026");
    expect(model.footer).toContain("valid photo ID");
    expect(model.footer).toContain(TOUR_CONFIRMATION_BRAND);
  });

  it("renders traveller, tour, payment and list sections from the record", () => {
    const model = buildTourConfirmation(client());
    // Blank optional sections (special instructions, notes) are dropped entirely.
    expect(model.sections.map((section) => section.title)).toEqual([
      "Traveller",
      "Tour",
      "Payment",
      "Inclusions",
      "Exclusions",
    ]);

    const section = (title: string) => {
      const found = model.sections.find((entry) => entry.title === title);
      if (!found) throw new Error(`Missing section ${title}`);
      return found;
    };

    expect(section("Traveller").fields).toEqual([
      { label: "Full name", value: "Asha Rao" },
      { label: "Mobile", value: "+91 98765 43210" },
      { label: "Email", value: "asha@example.test" },
      { label: "Address", value: "12 Lake View Road" },
      { label: "Emergency contact", value: "+91 90000 00000" },
      { label: "Travellers", value: "2" },
    ]);
    expect(section("Tour").fields).toEqual([
      { label: "Package", value: "Kashmir Delight" },
      { label: "Destination", value: "Kashmir" },
      { label: "Departure city", value: "Mumbai" },
      { label: "Travel dates", value: "12 Apr 2026 – 16 Apr 2026" },
      { label: "Duration", value: "5 Days / 4 Nights" },
      { label: "Hotel", value: "Houseboat" },
      { label: "Transport", value: "Tempo traveller" },
      { label: "Pickup", value: "Srinagar airport" },
    ]);
    // Amounts are written as ASCII "INR" so Helvetica can render every character.
    expect(section("Payment").fields).toEqual([
      { label: "Total tour amount", value: "INR 80,000" },
      { label: "Advance received", value: "INR 20,000" },
      { label: "Remaining balance", value: "INR 60,000" },
      { label: "Payment status", value: "Partially Paid" },
    ]);
    expect(section("Inclusions").fields).toEqual([]);
    expect(section("Inclusions").list).toEqual(["Houseboat stay", "Daily breakfast"]);
    expect(section("Exclusions").list).toEqual(["Flights"]);
  });

  it("keeps a sparse booking printable instead of showing empty rows", () => {
    const model = buildTourConfirmation(
      client({
        fullName: "   ",
        phone: "",
        email: "   ",
        address: "",
        travellers: 0,
        emergencyContact: "",
        packageName: "",
        destination: "",
        departureCity: "",
        startDate: "",
        endDate: "",
        days: 0,
        nights: 0,
        hotel: "",
        transport: "",
        pickup: "",
        inclusions: "",
        exclusions: "",
        totalAmount: 0,
        advanceReceived: 0,
        remainingAmount: 0,
        paymentStatus: "Pending",
      }),
    );
    expect(model.customerName).toBe("Traveller");
    expect(model.summary).toBe("Tour package · 0 Days / 0 Nights");
    expect(model.travelDates).toBe("Dates to be confirmed");
    expect(model.sections.map((section) => section.title)).toEqual(["Tour", "Payment"]);
    expect(model.sections[0]?.fields).toEqual([
      { label: "Package", value: "Tour package" },
      { label: "Travel dates", value: "Dates to be confirmed" },
      { label: "Duration", value: "0 Days / 0 Nights" },
    ]);
    expect(model.sections[1]?.fields).toEqual([
      { label: "Total tour amount", value: "INR 0" },
      { label: "Advance received", value: "INR 0" },
      { label: "Remaining balance", value: "INR 0" },
      { label: "Payment status", value: "Pending" },
    ]);
  });

  it("names the download after the traveller and the travel start date", () => {
    expect(tourConfirmationFileName(client())).toBe(
      "dream-planet-confirmation-asha-rao-2026-04-12.pdf",
    );
    expect(tourConfirmationFileName(client({ fullName: "", startDate: "" }))).toBe(
      "dream-planet-confirmation-client-undated.pdf",
    );
  });
});

describe("tour confirmation PDF", () => {
  // jsPDF is loaded on demand, so every PDF helper resolves a promise.
  it("renders the confirmation into a single A4 PDF", async () => {
    const pdf = await createTourConfirmationPdf(client());
    expect(pdf.internal.pageSize.getWidth()).toBeCloseTo(210, 0);
    expect(pdf.internal.pageSize.getHeight()).toBeCloseTo(297, 0);
    expect(pdf.getNumberOfPages()).toBe(1);

    const output = pdf.output();
    expect(typeof output).toBe("string");
    const text = output as string;
    expect(text.startsWith("%PDF-")).toBe(true);
    expect(text).toContain(TOUR_CONFIRMATION_BRAND.toUpperCase());
    expect(text).toContain("Tour Confirmation");
    expect(text).toContain("Booking reference: client-001");
    expect(text).toContain("Asha Rao");
    expect(text).toContain("TRAVELLER");
    expect(text).toContain("PAYMENT");
    expect(text).toContain("INR 80,000");
    expect(text).toContain("Houseboat stay");
    // Blank sections produce no PDF content, and no glyph Helvetica cannot draw.
    expect(text).not.toContain("SPECIAL INSTRUCTIONS");
    expect(text).not.toContain("₹");
  });

  it("adds pages when the inclusions run past one A4 sheet", async () => {
    const inclusions = Array.from(
      { length: 80 },
      (_, index) => `Day ${index + 1}: sightseeing and local transfers`,
    ).join("\n");
    const pdf = await createTourConfirmationPdf(client({ inclusions }));
    expect(pdf.getNumberOfPages()).toBeGreaterThan(1);
  });

  it("downloads the PDF under the confirmation file name", async () => {
    // jsPDF copies its plugin surface, `save` included, from `jsPDF.API` onto every
    // instance in the constructor, so replacing it keeps the test from writing a real
    // PDF into the workspace.
    const { jsPDF } = await import("jspdf");
    const api = jsPDF.API as unknown as { save: ((fileName: string) => void) | undefined };
    const save = vi.fn();
    const originalSave = api.save;
    api.save = save;
    try {
      await expect(downloadTourConfirmationPdf(client())).resolves.toBe(
        "dream-planet-confirmation-asha-rao-2026-04-12.pdf",
      );
      expect(save).toHaveBeenCalledWith("dream-planet-confirmation-asha-rao-2026-04-12.pdf");
    } finally {
      api.save = originalSave;
    }
  });
});

import { beforeEach, describe, expect, it } from "vitest";

import {
  cityHue,
  cityPayload,
  cityUpdatePayload,
  confirmedClientPayload,
  confirmedClientUpdatePayload,
  derivePaymentRows,
  destinationPayload,
  destinationUpdatePayload,
  enquiryPayload,
  formSettingPayload,
  formSettingUpdatePayload,
  mediaKeyToUrl,
  mediaUrlToKey,
  packagePayload,
  packageUpdatePayload,
  paymentBalance,
  paymentPayload,
  paymentUpdatePayload,
  reviewPayload,
  reviewUpdatePayload,
  setMediaUrlOverrides,
  settingsPayload,
  toCity,
  toConfirmedClient,
  toDestination,
  toEnquiry,
  toFormSetting,
  toItineraryPdf,
  toPackage,
  toPayment,
  toReview,
  toSettings,
  withConfirmedClientLabels,
  type ApiConfirmedClient,
  type ApiDestination,
  type ApiEnquiry,
  type ApiFormSetting,
  type ApiPackage,
  type ApiPayment,
  type ApiReview,
  type ApiSettings,
  type PaymentPayload,
} from "@/lib/crm/api-catalog";
import type {
  City,
  ConfirmedClient,
  Destination,
  Enquiry,
  FormSetting,
  Review,
  SaleRecord,
  TravelPackage,
} from "@/lib/crm/types";

const IMAGE_KEY = "kashmir-card";
const IMAGE_URL = "https://cdn.dreamplanet.test/media/site/kashmir/card.jpg";

beforeEach(() => {
  setMediaUrlOverrides([{ key: IMAGE_KEY, url: IMAGE_URL }]);
});

describe("media key mapping", () => {
  it("round-trips a live media record", () => {
    expect(mediaKeyToUrl(IMAGE_KEY)).toBe(IMAGE_URL);
    expect(mediaUrlToKey(IMAGE_URL)).toBe(IMAGE_KEY);
  });

  it("passes absolute URLs through and rejects unknown URLs", () => {
    expect(mediaKeyToUrl("https://example.test/x.jpg")).toBe("https://example.test/x.jpg");
    expect(mediaUrlToKey("https://unknown.test/nope.jpg")).toBe("");
    expect(mediaKeyToUrl("   ")).toBe("");
  });
});

const apiDestination: ApiDestination = {
  slug: "kashmir",
  name: "Kashmir",
  region: "domestic",
  country: "India",
  image: IMAGE_KEY,
  mood: "Paradise on earth",
  blurb: "Dal lake and gardens.",
  bestTime: "Mar – Oct",
  published: true,
  updatedAt: "2026-01-02T00:00:00.000Z",
};

describe("destinations translation", () => {
  it("maps the API record onto the CRM view model", () => {
    const destination = toDestination(apiDestination);
    expect(destination.id).toBe("kashmir");
    expect(destination.slug).toBe("kashmir");
    expect(destination.description).toBe("Dal lake and gardens.");
    expect(destination.image).toBe(IMAGE_URL);
    expect(destination.status).toBe("published");
    expect(destination.updatedAt).toBe("2026-01-02T00:00:00.000Z");
  });

  it("treats unpublished records as drafts", () => {
    expect(toDestination({ ...apiDestination, published: false }).status).toBe("draft");
  });

  it("sends blurb/published and omits the slug on update", () => {
    const record: Destination = {
      ...toDestination(apiDestination),
      description: "  Updated blurb.  ",
      status: "draft",
    };
    expect(destinationPayload(record)).toEqual({
      slug: "kashmir",
      name: "Kashmir",
      region: "domestic",
      country: "India",
      image: IMAGE_KEY,
      mood: "Paradise on earth",
      blurb: "Updated blurb.",
      bestTime: "Mar – Oct",
      itineraryPdf: null,
      published: false,
    });
    expect("slug" in destinationUpdatePayload(record)).toBe(false);
  });
});

describe("itinerary PDF references", () => {
  const PDF_KEY = "itineraries-kashmir-days-1a2b3c4d";
  const PDF_URL = "https://cdn.dreamplanet.test/media/pdfs/itineraries/kashmir-days.pdf";

  beforeEach(() => {
    setMediaUrlOverrides([
      { key: IMAGE_KEY, url: IMAGE_URL },
      {
        key: PDF_KEY,
        url: PDF_URL,
        filename: "kashmir-days.pdf",
        contentType: "application/pdf",
        size: 2048,
      },
    ]);
  });

  it("resolves a media key to an R2 PDF reference", () => {
    expect(toItineraryPdf(PDF_KEY)).toEqual({
      mediaKey: PDF_KEY,
      name: "kashmir-days.pdf",
      url: PDF_URL,
      contentType: "application/pdf",
      size: 2048,
    });
    expect(toItineraryPdf(null)).toBeNull();
    expect(toItineraryPdf("")).toBeNull();
    // Unknown keys still surface as references, just without a resolvable URL.
    expect(toItineraryPdf("unknown-pdf")).toEqual({
      mediaKey: "unknown-pdf",
      name: "unknown-pdf.pdf",
      url: "",
    });
  });

  it("maps destination itineraryPdf keys and sends the key back on save", () => {
    const destination = toDestination({ ...apiDestination, itineraryPdf: PDF_KEY });
    expect(destination.itineraryPdf).toEqual({
      mediaKey: PDF_KEY,
      name: "kashmir-days.pdf",
      url: PDF_URL,
      contentType: "application/pdf",
      size: 2048,
    });
    expect(destinationPayload(destination).itineraryPdf).toBe(PDF_KEY);
    expect(destinationPayload({ ...destination, itineraryPdf: null }).itineraryPdf).toBeNull();
    expect(toDestination(apiDestination).itineraryPdf).toBeNull();
  });
});

const apiPackage: ApiPackage = {
  slug: "kashmir-honeymoon",
  title: "Kashmir Honeymoon",
  destination: "kashmir",
  image: IMAGE_KEY,
  gallery: [IMAGE_KEY],
  nights: 7,
  days: 8,
  price: 42000,
  priceNote: "per couple",
  category: "Honeymoon",
  popularity: 3,
  summary: "Seven nights in the valley.",
  highlights: ["Dal lake"],
  itinerary: [{ title: "Arrive", text: "Srinagar" }],
  inclusions: ["Stay"],
  exclusions: [],
  info: [],
  fromItinerary: true,
  departures: ["mumbai"],
  published: true,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
};

describe("packages translation", () => {
  it("maps slugs, media keys and flags onto the CRM view model", () => {
    const pkg = toPackage(apiPackage);
    expect(pkg.id).toBe("kashmir-honeymoon");
    expect(pkg.destinationId).toBe("kashmir");
    expect(pkg.departureCityIds).toEqual(["mumbai"]);
    expect(pkg.image).toBe(IMAGE_URL);
    expect(pkg.gallery).toEqual([IMAGE_URL]);
    expect(pkg.signature).toBe(true);
    expect(pkg.status).toBe("published");
    expect(pkg.itinerary).toEqual([{ title: "Arrive", text: "Srinagar" }]);
    expect(pkg.updatedAt).toBe("2026-01-02T00:00:00.000Z");
  });

  it("builds a trimmed API payload and drops unusable gallery URLs", () => {
    const record: TravelPackage = {
      ...toPackage(apiPackage),
      title: "  Kashmir Honeymoon  ",
      summary: "  Seven nights in the valley.  ",
      priceNote: " per couple ",
      category: "Beach",
      status: "draft",
      highlights: [" Dal lake ", ""],
      gallery: [IMAGE_URL, "https://unknown.test/x.jpg"],
    };
    expect(packagePayload(record)).toEqual({
      slug: "kashmir-honeymoon",
      title: "Kashmir Honeymoon",
      destination: "kashmir",
      image: IMAGE_KEY,
      gallery: [IMAGE_KEY],
      nights: 7,
      days: 8,
      price: 42000,
      priceNote: "per couple",
      category: "Family",
      popularity: 3,
      summary: "Seven nights in the valley.",
      highlights: ["Dal lake"],
      itinerary: [{ title: "Arrive", text: "Srinagar" }],
      inclusions: ["Stay"],
      exclusions: [],
      info: [],
      fromItinerary: true,
      departures: ["mumbai"],
      published: false,
    });
    expect("slug" in packageUpdatePayload(record)).toBe(false);
  });
});

describe("departure cities translation", () => {
  const baseCity: City = {
    id: "mumbai",
    slug: "mumbai",
    name: " Mumbai ",
    code: "bom",
    landmark: " Gateway of India ",
    image: "",
    active: false,
    updatedAt: "",
  };

  it("maps published to active and resolves the image key", () => {
    const city = toCity({
      slug: "mumbai",
      name: "Mumbai",
      code: "BOM",
      landmark: "Gateway of India",
      hue: 12,
      image: IMAGE_KEY,
      published: false,
    });
    expect(city.id).toBe("mumbai");
    expect(city.active).toBe(false);
    expect(city.image).toBe(IMAGE_URL);
  });

  it("derives the hue from the slug and omits an empty image on create", () => {
    const payload = cityPayload(baseCity);
    expect(payload).toEqual({
      slug: "mumbai",
      name: "Mumbai",
      code: "BOM",
      landmark: "Gateway of India",
      hue: cityHue("mumbai"),
      published: false,
    });
    expect("image" in payload).toBe(false);
    expect(cityHue("mumbai")).toBe(cityHue("mumbai"));
    expect(cityHue("mumbai")).toBeGreaterThanOrEqual(0);
    expect(cityHue("mumbai")).toBeLessThan(360);
  });

  it("sends a null image and no slug on update", () => {
    const payload = cityUpdatePayload(baseCity);
    expect(payload).toEqual({
      name: "Mumbai",
      code: "BOM",
      landmark: "Gateway of India",
      hue: cityHue("mumbai"),
      published: false,
      image: null,
    });
    expect("slug" in payload).toBe(false);
    expect(cityUpdatePayload({ ...baseCity, image: IMAGE_URL }).image).toBe(IMAGE_KEY);
  });
});

const apiEnquiry: ApiEnquiry = {
  id: "enq-001",
  type: "Package enquiry",
  name: "Asha Rao",
  phone: "+91 98765 43210",
  email: "asha@example.test",
  destinationId: "kashmir",
  packageId: "kashmir-honeymoon",
  departureCityId: "mumbai",
  status: "New",
  fields: [{ label: "Travellers", value: "2" }],
  message: "Looking for a March trip.",
  notes: [{ id: "note-01", text: "Called once", at: "2026-01-03T10:00:00.000Z" }],
  followUpDate: "2026-01-05",
  submittedAt: "2026-01-02T09:00:00.000Z",
};

describe("enquiries translation", () => {
  it("maps the API record onto the CRM view model", () => {
    const enquiry = toEnquiry(apiEnquiry);
    expect(enquiry.id).toBe("enq-001");
    expect(enquiry.sample).toBe(false);
    expect(enquiry.type).toBe("Package enquiry");
    expect(enquiry.status).toBe("New");
    expect(enquiry.submittedAt).toBe("2026-01-02T09:00:00.000Z");
    expect(enquiry.fields).toEqual([{ label: "Travellers", value: "2" }]);
    expect(enquiry.notes).toEqual([
      { id: "note-01", text: "Called once", at: "2026-01-03T10:00:00.000Z" },
    ]);
  });

  it("falls back to safe types and statuses for unexpected API values", () => {
    const enquiry = toEnquiry({
      ...apiEnquiry,
      type: "Mystery" as ApiEnquiry["type"],
      status: "Pending" as ApiEnquiry["status"],
    });
    expect(enquiry.type).toBe("Custom trip");
    expect(enquiry.status).toBe("New");
  });

  it("maps custom destinations and keeps legacy records compatible", () => {
    const custom = toEnquiry({
      ...apiEnquiry,
      destinationId: "",
      customDestination: "Japan",
      departureCityId: "mumbai",
    });
    expect(custom.customDestination).toBe("Japan");
    expect(custom.destinationId).toBe("");
    expect(custom.departureCityId).toBe("mumbai");
    expect(enquiryPayload(custom)).toMatchObject({
      destinationId: "",
      customDestination: "Japan",
    });
    expect("departureCityId" in enquiryPayload(custom)).toBe(false);

    // Enquiries stored before custom destinations existed load with an empty value.
    const legacy = toEnquiry(apiEnquiry);
    expect(legacy.customDestination).toBe("");
    expect(enquiryPayload({ ...legacy, customDestination: "  Vietnam  " }).customDestination).toBe(
      "Vietnam",
    );
  });

  it("trims the payload and never sends server-owned or Website-owned fields", () => {
    const record: Enquiry = {
      ...toEnquiry(apiEnquiry),
      name: "  Asha Rao  ",
      phone: " +91 98765 43210 ",
      message: "  Looking for a March trip.  ",
      followUpDate: " 2026-01-05 ",
      fields: [
        { label: " Travellers ", value: " 2 " },
        { label: "   ", value: "dropped" },
      ],
      notes: [
        { id: " note-01 ", text: " Called once ", at: " 2026-01-03T10:00:00.000Z " },
        { id: "note-02", text: "   ", at: "2026-01-04T10:00:00.000Z" },
      ],
    };
    const payload = enquiryPayload(record);

    expect(payload).toEqual({
      type: "Package enquiry",
      name: "Asha Rao",
      phone: "+91 98765 43210",
      email: "asha@example.test",
      destinationId: "kashmir",
      customDestination: "",
      packageId: "kashmir-honeymoon",
      status: "New",
      message: "Looking for a March trip.",
      fields: [{ label: "Travellers", value: "2" }],
      notes: [{ id: "note-01", text: "Called once", at: "2026-01-03T10:00:00.000Z" }],
      followUpDate: "2026-01-05",
    });
    expect("id" in payload).toBe(false);
    expect("submittedAt" in payload).toBe(false);
    // The Website captures departureCityId; a CRM edit must not clear it.
    expect("departureCityId" in payload).toBe(false);
  });
});

const apiFormSetting: ApiFormSetting = {
  id: "general",
  name: "General enquiry",
  usedOn: "/plan, /contact, package pages",
  heading: "Tell us the dream.",
  description: "Share a few details.",
  fields: [
    {
      key: "name",
      label: "Name",
      kind: "input",
      placeholder: "Your full name",
      help: "",
      required: true,
      options: [],
    },
    {
      key: "budget",
      label: "Budget per person",
      kind: "select",
      placeholder: "",
      help: "",
      required: false,
      options: ["Under ₹40,000", "Flexible"],
    },
  ],
  submitLabel: "Send enquiry",
  successMessage: "Thank you.",
  popupEnabled: true,
  popupHeading: "A journey shaped around you.",
  popupDescription: "Tell us what inspires you.",
  active: true,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
};

describe("form settings translation", () => {
  it("maps the API record onto the CRM view model", () => {
    const form = toFormSetting(apiFormSetting);
    expect(form.id).toBe("general");
    expect(form.active).toBe(true);
    expect(form.fields.map((field) => field.key)).toEqual(["name", "budget"]);
    expect(form.fields[1]?.options).toEqual(["Under ₹40,000", "Flexible"]);
    expect(form.popupEnabled).toBe(true);
    expect(form.popupHeading).toBe("A journey shaped around you.");
  });

  it("treats records without an active flag as active and keeps inactive forms inactive", () => {
    const withoutActive = { ...apiFormSetting };
    delete withoutActive.active;
    expect(toFormSetting(withoutActive).active).toBe(true);
    expect(toFormSetting({ ...apiFormSetting, active: false }).active).toBe(false);
  });

  it("trims the payload, drops blank options and omits the id on update", () => {
    const record: FormSetting = {
      ...toFormSetting(apiFormSetting),
      heading: "  Tell us the dream.  ",
      active: false,
      fields: [
        {
          key: " name ",
          label: " Name ",
          kind: "input",
          placeholder: " Your full name ",
          help: " ",
          required: true,
          options: [],
        },
        {
          key: "budget",
          label: "Budget per person",
          kind: "select",
          placeholder: "",
          help: "",
          required: false,
          options: [" Under ₹40,000 ", "  ", "Flexible"],
        },
      ],
    };

    const payload = formSettingPayload(record);
    expect(payload.id).toBe("general");
    expect(payload.heading).toBe("Tell us the dream.");
    expect(payload.active).toBe(false);
    expect(payload.fields).toEqual([
      {
        key: "name",
        label: "Name",
        kind: "input",
        placeholder: "Your full name",
        help: "",
        required: true,
        options: [],
      },
      {
        key: "budget",
        label: "Budget per person",
        kind: "select",
        placeholder: "",
        help: "",
        required: false,
        options: ["Under ₹40,000", "Flexible"],
      },
    ]);
    expect("createdAt" in payload).toBe(false);
    expect("updatedAt" in payload).toBe(false);
    expect("id" in formSettingUpdatePayload(record)).toBe(false);
  });
});

const apiReview: ApiReview = {
  id: "rev-001",
  name: "Neha Kulkarni",
  rating: 5,
  title: "A week in paradise",
  text: "Dal Lake at sunrise was unforgettable.",
  destinationId: "kashmir",
  images: [IMAGE_KEY, "missing-key"],
  status: "pending",
  featured: false,
  createdAt: "2026-01-02T09:00:00.000Z",
  updatedAt: "2026-01-03T09:00:00.000Z",
};

describe("reviews translation", () => {
  it("maps the API record onto the CRM view model and resolves photo keys", () => {
    const review = toReview(apiReview);
    expect(review.id).toBe("rev-001");
    expect(review.name).toBe("Neha Kulkarni");
    expect(review.rating).toBe(5);
    expect(review.destinationId).toBe("kashmir");
    expect(review.createdAt).toBe("2026-01-02T09:00:00.000Z");
    expect(review.status).toBe("pending");
    expect(review.featured).toBe(false);
    // Keys missing from the media library are dropped instead of rendering broken images.
    expect(review.images).toEqual([IMAGE_URL]);
  });

  it("falls back to pending for an unexpected status", () => {
    const review = toReview({ ...apiReview, status: "archived" as ApiReview["status"] });
    expect(review.status).toBe("pending");
    expect(toReview({ ...apiReview, status: "published" }).status).toBe("published");
  });

  it("maps a custom destination and sends it back on save", () => {
    const custom = toReview({
      ...apiReview,
      destinationId: "",
      customDestination: "Japan",
    });
    expect(custom.destinationId).toBe("");
    expect(custom.customDestination).toBe("Japan");
    expect(reviewPayload(custom)).toMatchObject({
      destinationId: "",
      customDestination: "Japan",
    });

    // Reviews stored before custom destinations existed load with an empty value.
    expect(toReview(apiReview).customDestination).toBe("");
    expect(
      reviewPayload({ ...toReview(apiReview), customDestination: "  Vietnam  " }).customDestination,
    ).toBe("Vietnam");
  });

  it("sends trimmed fields and media keys on create, never server-owned fields", () => {
    const record: Review = {
      ...toReview(apiReview),
      name: "  Neha Kulkarni  ",
      title: "  A week in paradise  ",
      text: "  Dal Lake at sunrise was unforgettable.  ",
      status: "published",
      featured: true,
      images: [IMAGE_URL, "https://unknown.test/x.jpg"],
    };
    const payload = reviewPayload(record);
    expect(payload).toEqual({
      name: "Neha Kulkarni",
      rating: 5,
      title: "A week in paradise",
      text: "Dal Lake at sunrise was unforgettable.",
      destinationId: "kashmir",
      customDestination: "",
      images: [IMAGE_KEY],
      status: "published",
      featured: true,
    });
    expect("id" in payload).toBe(false);
    expect("createdAt" in payload).toBe(false);
    expect("updatedAt" in payload).toBe(false);
  });

  it("clamps the rating and leaves photos untouched on update", () => {
    const record: Review = { ...toReview(apiReview), rating: 9 };
    expect(reviewPayload(record).rating).toBe(5);
    expect(reviewPayload({ ...record, rating: 0.4 }).rating).toBe(1);
    const update = reviewUpdatePayload(record);
    expect(update).toMatchObject({ name: "Neha Kulkarni", rating: 5, status: "pending" });
    // A plain text edit must never clear photos, even keys that failed to resolve.
    expect("images" in update).toBe(false);
    expect("id" in update).toBe(false);
  });

  it("sends media keys back when the editor changed the photos", () => {
    const record: Review = { ...toReview(apiReview), images: [IMAGE_URL] };
    const update = reviewUpdatePayload(record, { includeImages: true });
    // The photo URL goes back as the media key the API validates.
    expect(update.images).toEqual([IMAGE_KEY]);
    expect("id" in update).toBe(false);
    expect("createdAt" in update).toBe(false);
    // Clearing the gallery in the editor sends an empty list, not a missing field.
    expect(reviewUpdatePayload({ ...record, images: [] }, { includeImages: true }).images).toEqual(
      [],
    );
    expect("images" in reviewUpdatePayload({ ...record, images: [] })).toBe(false);
  });
});

describe("payments translation", () => {
  const apiPayment: ApiPayment = {
    id: "payment-001",
    saleId: "sale-001",
    amount: 30000,
    method: "UPI",
    paymentDate: "2026-03-05",
    reference: "UTR-8842",
    notes: "Second installment",
    createdAt: "2026-03-05T10:00:00.000Z",
    updatedAt: "2026-03-05T10:00:00.000Z",
  };

  const sale = (overrides: Partial<SaleRecord> = {}): SaleRecord => ({
    id: "sale-001",
    customerName: "Ravi Deshmukh",
    phone: "+91 98765 43210",
    packageId: "kashmir-delight",
    packageName: "Kashmir Delight",
    destination: "Kashmir",
    travelDate: "2026-04-12",
    travellers: 2,
    saleAmount: 80000,
    advanceAmount: 20000,
    remainingAmount: 60000,
    saleDate: "2026-02-10",
    source: "Instagram",
    notes: "",
    paymentStatus: "Partially Paid",
    ...overrides,
  });

  it("maps a receipt and falls back to the default method", () => {
    expect(toPayment(apiPayment)).toEqual({
      id: "payment-001",
      saleId: "sale-001",
      amount: 30000,
      method: "UPI",
      paymentDate: "2026-03-05",
      reference: "UTR-8842",
      notes: "Second installment",
    });
    expect(toPayment({ ...apiPayment, method: "Crypto", reference: "", notes: "" }).method).toBe(
      "Bank transfer",
    );
  });

  it("sends only receipt fields on create and update", () => {
    const draft: PaymentPayload = {
      saleId: " sale-001 ",
      amount: 12000.9,
      method: "Cash",
      paymentDate: " 2026-03-08 ",
      reference: "  RCPT-1  ",
      notes: "  Balance paid  ",
    };
    const payload = paymentPayload(draft);
    expect(payload).toEqual({
      saleId: "sale-001",
      amount: 12000,
      method: "Cash",
      paymentDate: "2026-03-08",
      reference: "RCPT-1",
      notes: "Balance paid",
    });
    // No server ids, timestamps or derived booking balance in the body.
    expect(Object.keys(payload).sort()).toEqual([
      "amount",
      "method",
      "notes",
      "paymentDate",
      "reference",
      "saleId",
    ]);
    expect(paymentPayload({ ...draft, method: "Bitcoin" }).method).toBe("Bank transfer");
    expect(paymentUpdatePayload(draft)).toEqual(payload);
  });

  it("derives received, outstanding and status from the sale and its receipts", () => {
    expect(
      paymentBalance({ saleAmount: 80000, advanceAmount: 20000 }, [{ amount: 30000 }]),
    ).toEqual({ amountPaid: 50000, remainingAmount: 30000, status: "Partially Paid" });
    expect(
      paymentBalance({ saleAmount: 80000, advanceAmount: 20000 }, [{ amount: 60000 }]),
    ).toEqual({ amountPaid: 80000, remainingAmount: 0, status: "Paid" });
    expect(paymentBalance({ saleAmount: 80000, advanceAmount: 0 }, [])).toEqual({
      amountPaid: 0,
      remainingAmount: 80000,
      status: "Pending",
    });
  });

  it("builds one row per booking with receipts newest first", () => {
    const receipts = [
      toPayment({ ...apiPayment, id: "payment-001", amount: 30000, paymentDate: "2026-03-05" }),
      toPayment({
        ...apiPayment,
        id: "payment-002",
        amount: 15000,
        method: "Cash",
        paymentDate: "2026-03-18",
        reference: "RCPT-2",
        notes: "",
      }),
      toPayment({ ...apiPayment, id: "payment-003", saleId: "sale-missing", amount: 5000 }),
    ];
    const rows = derivePaymentRows(
      [sale(), sale({ id: "sale-002", customerName: "Neha Kulkarni", phone: "+91 90000 00000" })],
      receipts,
    );
    // Bookings without receipts and receipts for unknown sales are left out.
    expect(rows).toHaveLength(1);
    const row = rows[0]!;
    expect(row.id).toBe("sale-001");
    expect(row.customerName).toBe("Ravi Deshmukh");
    expect(row.packageName).toBe("Kashmir Delight");
    expect(row.totalAmount).toBe(80000);
    expect(row.amountPaid).toBe(65000);
    expect(row.remainingAmount).toBe(15000);
    expect(row.status).toBe("Partially Paid");
    // The newest receipt supplies the row's headline date, method and reference.
    expect(row.paymentDate).toBe("2026-03-18");
    expect(row.method).toBe("Cash");
    expect(row.reference).toBe("RCPT-2");
    expect(row.history.map((entry) => entry.id)).toEqual(["payment-002", "payment-001"]);
    expect(row.history[1]).toEqual({
      id: "payment-001",
      amount: 30000,
      date: "2026-03-05",
      method: "UPI",
      reference: "UTR-8842",
      notes: "Second installment",
    });
  });
});

describe("confirmed clients translation", () => {
  const apiConfirmedClient: ApiConfirmedClient = {
    id: "client-001",
    fullName: "Asha Rao",
    phone: "+91 98765 43210",
    email: "asha@example.test",
    address: "12 Lake View Road",
    travellers: 2,
    emergencyContact: "+91 90000 00000",
    packageId: "kashmir-honeymoon",
    departureCity: "Mumbai",
    startDate: "2026-04-12",
    endDate: "2026-04-16",
    days: 5,
    nights: 4,
    hotel: "Houseboat",
    transport: "Tempo traveller",
    pickup: "Srinagar airport",
    inclusions: "Houseboat stay, Breakfast",
    exclusions: "Flights",
    specialInstructions: "Late arrival",
    notes: "Anniversary trip",
    totalAmount: 80000,
    advanceReceived: 20000,
    remainingAmount: 60000,
    paymentStatus: "Partially Paid",
    documents: [{ id: "doc-001", name: "Flight ticket", kind: "ticket" }],
    createdAt: "2026-02-10T09:00:00.000Z",
    updatedAt: "2026-02-10T09:00:00.000Z",
  };

  const client = (overrides: Partial<ConfirmedClient> = {}): ConfirmedClient => ({
    ...toConfirmedClient(apiConfirmedClient),
    ...overrides,
  });

  it("maps the API record onto the CRM view model with its derived balance", () => {
    const record = toConfirmedClient(apiConfirmedClient);
    expect(record).toEqual({
      id: "client-001",
      fullName: "Asha Rao",
      phone: "+91 98765 43210",
      email: "asha@example.test",
      address: "12 Lake View Road",
      travellers: 2,
      emergencyContact: "+91 90000 00000",
      packageId: "kashmir-honeymoon",
      // The API stores the slug only; labels arrive from the catalogs later.
      packageName: "kashmir-honeymoon",
      destination: "",
      departureCity: "Mumbai",
      startDate: "2026-04-12",
      endDate: "2026-04-16",
      days: 5,
      nights: 4,
      hotel: "Houseboat",
      transport: "Tempo traveller",
      pickup: "Srinagar airport",
      inclusions: "Houseboat stay, Breakfast",
      exclusions: "Flights",
      specialInstructions: "Late arrival",
      notes: "Anniversary trip",
      totalAmount: 80000,
      advanceReceived: 20000,
      remainingAmount: 60000,
      paymentStatus: "Partially Paid",
      documents: [{ id: "doc-001", name: "Flight ticket", kind: "ticket" }],
    });
    expect(
      toConfirmedClient({ ...apiConfirmedClient, paymentStatus: "Refunded" as never })
        .paymentStatus,
    ).toBe("Pending");
    expect(toConfirmedClient({ ...apiConfirmedClient, paymentStatus: "Paid" }).paymentStatus).toBe(
      "Paid",
    );
  });

  it("resolves the package title and destination name, keeping an unknown slug visible", () => {
    const packages = [toPackage(apiPackage)];
    const destinations = [toDestination(apiDestination)];
    const resolved = withConfirmedClientLabels([client()], packages, destinations);
    expect(resolved[0]?.packageName).toBe("Kashmir Honeymoon");
    expect(resolved[0]?.destination).toBe("Kashmir");

    // A package deleted from the catalog still shows its slug instead of a blank row.
    const missing = withConfirmedClientLabels(
      [client({ packageId: "retired-package" })],
      packages,
      destinations,
    );
    expect(missing[0]?.packageName).toBe("retired-package");
    expect(missing[0]?.destination).toBe("");
  });

  it("sends only editable fields and never the server-owned balance", () => {
    const payload = confirmedClientPayload(
      client({
        fullName: "  Asha Rao  ",
        phone: " +91 98765 43210 ",
        email: " asha@example.test ",
        address: "  12 Lake View Road  ",
        travellers: 2.9,
        emergencyContact: " +91 90000 00000 ",
        packageId: " kashmir-honeymoon ",
        departureCity: " Mumbai ",
        startDate: " 2026-04-12 ",
        endDate: " 2026-04-16 ",
        days: 5.8,
        nights: 4.2,
        hotel: " Houseboat ",
        transport: " Tempo traveller ",
        pickup: " Srinagar airport ",
        inclusions: " Houseboat stay, Breakfast ",
        exclusions: " Flights ",
        specialInstructions: " Late arrival ",
        notes: " Anniversary trip ",
        totalAmount: 80000.7,
        advanceReceived: 20000.2,
        documents: [{ id: "doc-001", name: " Flight ticket ", kind: "ticket" }],
      }),
    );
    expect(payload).toEqual({
      fullName: "Asha Rao",
      phone: "+91 98765 43210",
      email: "asha@example.test",
      address: "12 Lake View Road",
      travellers: 2,
      emergencyContact: "+91 90000 00000",
      packageId: "kashmir-honeymoon",
      departureCity: "Mumbai",
      startDate: "2026-04-12",
      endDate: "2026-04-16",
      days: 5,
      nights: 4,
      hotel: "Houseboat",
      transport: "Tempo traveller",
      pickup: "Srinagar airport",
      inclusions: "Houseboat stay, Breakfast",
      exclusions: "Flights",
      specialInstructions: "Late arrival",
      notes: "Anniversary trip",
      totalAmount: 80000,
      advanceReceived: 20000,
      documents: [{ id: "doc-001", name: "Flight ticket", kind: "ticket" }],
    });
    // The API derives the balance from the two amounts, so nothing derived is sent back.
    expect(Object.keys(payload)).not.toContain("remainingAmount");
    expect(Object.keys(payload)).not.toContain("paymentStatus");
    expect(Object.keys(payload)).not.toContain("packageName");
    expect(Object.keys(payload)).not.toContain("destination");
    expect(Object.keys(payload)).not.toContain("id");
    expect(confirmedClientUpdatePayload(client())).toEqual(confirmedClientPayload(client()));
  });
});

const apiSettings: ApiSettings = {
  id: "general",
  business: {
    name: "Dream Planet Travel Agency",
    tagline: "Travel for your soul",
    phone: "8390880831",
    otherPhones: "8983269562, 8850796538",
    email: "info@dreamplanettravel.in",
    address: "Virar West, Maharashtra",
    whatsapp: "918390880831",
    website: "www.dreamplanettravel.in",
  },
  social: {
    instagram: "https://instagram.com/dreamplanet",
    facebook: "",
    youtube: "",
    other: [{ label: "Travel blog", url: "https://blog.dreamplanet.test" }],
  },
  seo: { title: "Dream Planet", description: "Cinematic journeys.", image: IMAGE_KEY },
  website: {
    headerCtaLabel: "Plan Your Trip",
    headerCtaLink: "/plan",
    headerPhone: "8390880831",
    footerDescription: "Journeys planned personally from Virar West.",
    footerCopyright: "© 2026 Dream Planet Travel Agency",
    services: ["Group Tours", "Forex"],
    popupEnabled: true,
    popupDelaySeconds: 8,
    popupHeading: "A journey shaped around you.",
    popupDescription: "Tell us what inspires you.",
  },
  updatedAt: "2026-01-02T00:00:00.000Z",
};

describe("settings translation", () => {
  it("resolves the SEO media key to its R2 URL and sends the key back", () => {
    const settings = toSettings(apiSettings);
    expect(settings.seo.image).toBe(IMAGE_URL);
    expect(settings.business.name).toBe("Dream Planet Travel Agency");
    expect(settings.social.other).toEqual([
      { label: "Travel blog", url: "https://blog.dreamplanet.test" },
    ]);
    expect(settings.website.services).toEqual(["Group Tours", "Forex"]);

    const payload = settingsPayload(settings);
    expect(payload.seo.image).toBe(IMAGE_KEY);
    expect(payload.seo.image).not.toBe(IMAGE_URL);
    // Only the four editable groups are sent; server-owned metadata stays out.
    expect(Object.keys(payload).sort()).toEqual(["business", "seo", "social", "website"]);
    expect("id" in payload).toBe(false);
  });

  it("trims every field and drops blank social links, services and images", () => {
    const settings = toSettings(apiSettings);
    const payload = settingsPayload({
      ...settings,
      business: { ...settings.business, name: "  Dream Planet  ", address: " Virar West " },
      social: {
        ...settings.social,
        instagram: "  https://instagram.com/dreamplanet  ",
        other: [
          { label: "  Travel blog  ", url: " https://blog.dreamplanet.test " },
          { label: "", url: "" },
          { label: "   ", url: "   " },
        ],
      },
      seo: { ...settings.seo, image: "" },
      website: {
        ...settings.website,
        headerCtaLabel: " Plan Your Trip ",
        services: [" Group Tours ", "", "   ", "Forex"],
      },
    });
    expect(payload.business.name).toBe("Dream Planet");
    expect(payload.business.address).toBe("Virar West");
    expect(payload.social.instagram).toBe("https://instagram.com/dreamplanet");
    expect(payload.social.other).toEqual([
      { label: "Travel blog", url: "https://blog.dreamplanet.test" },
    ]);
    expect(payload.seo.image).toBe("");
    expect(payload.website.headerCtaLabel).toBe("Plan Your Trip");
    expect(payload.website.services).toEqual(["Group Tours", "Forex"]);
  });

  it("sends an empty media key for an image URL that isn't in the library", () => {
    const settings = toSettings(apiSettings);
    const payload = settingsPayload({
      ...settings,
      seo: { ...settings.seo, image: "https://unknown.test/og.jpg" },
    });
    expect(payload.seo.image).toBe("");
  });
});

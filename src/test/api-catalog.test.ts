import { beforeEach, describe, expect, it } from "vitest";

import {
  cityHue,
  cityPayload,
  cityUpdatePayload,
  destinationPayload,
  destinationUpdatePayload,
  enquiryPayload,
  formSettingPayload,
  formSettingUpdatePayload,
  mediaKeyToUrl,
  mediaUrlToKey,
  packagePayload,
  packageUpdatePayload,
  setMediaUrlOverrides,
  toCity,
  toDestination,
  toEnquiry,
  toFormSetting,
  toItineraryPdf,
  toPackage,
  type ApiDestination,
  type ApiEnquiry,
  type ApiFormSetting,
  type ApiPackage,
} from "@/lib/crm/api-catalog";
import type { City, Destination, Enquiry, FormSetting, TravelPackage } from "@/lib/crm/types";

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

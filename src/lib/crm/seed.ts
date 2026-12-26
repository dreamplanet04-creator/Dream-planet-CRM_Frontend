import { experienceSeedForms, experienceSeedPages } from "./seed-generated";
import { rawCities, rawDestinations, rawPackages, rawReviews, siteMedia } from "./seed-catalog";
import type {
  Db,
  Enquiry,
  EnquiryStatus,
  EnquiryType,
  FormSetting,
  ItineraryPdf,
  SeedForm,
  SeedPage,
} from "./types";

const img = (key: string) => siteMedia[key] ?? "";

const MEDIA_KEY_PATTERN = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;

/**
 * Keeps only a valid R2 media-key reference for an itinerary PDF. Legacy saves
 * stored the PDF itself as a `data:application/pdf;base64,…` data URL; those and
 * any other non-reference values are dropped so browser storage never holds files.
 */
function sanitizeItineraryPdf(value: ItineraryPdf | null | undefined): ItineraryPdf | null {
  if (!value || typeof value !== "object") return null;
  const mediaKey = typeof value.mediaKey === "string" ? value.mediaKey.trim() : "";
  if (!MEDIA_KEY_PATTERN.test(mediaKey)) return null;
  const name =
    typeof value.name === "string" && value.name.trim() ? value.name.trim() : `${mediaKey}.pdf`;
  return { mediaKey, name, url: "" };
}
const day = (d: string, time = "09:30") => `2026-${d}T${time}:00.000Z`;

/**
 * R2 image catalogue for the built-in demo records.
 *
 * Every value comes from `siteMedia` — the verified Cloudflare R2 public URLs of the
 * Firestore media records. Browser-persisted demo data never carries images:
 * `stripImageFields` empties every image field before a dataset is written to browser
 * storage, and `attachDemoR2Images` re-attaches these R2 URLs when it is read back.
 * Records outside this catalogue keep an empty image so the UI shows a placeholder.
 */
const destinationR2Images: Record<string, string> = Object.fromEntries(
  rawDestinations.map((d) => [d.slug, img(d.image)]),
);
const packageR2Images: Record<string, { image: string; gallery: string[] }> = Object.fromEntries(
  rawPackages.map((p) => [
    p.slug,
    { image: img(p.image), gallery: p.gallery.map((key) => img(key)) },
  ]),
);
const cityR2Images: Record<string, string> = Object.fromEntries(
  rawCities.map((c) => [c.slug, img(c.image)]),
);
const reviewR2Images: Record<string, string[]> = Object.fromEntries(
  rawReviews.map((r) => [r.id, r.images.map((key: string) => img(key))]),
);

/**
 * Returns a copy of the demo dataset with every image field emptied, so browser
 * storage only ever holds non-image demo state (no image URLs, base64 image data,
 * blobs or local image paths). Unknown/legacy collections are dropped; keep this
 * list in step with `Db`.
 */
export function stripImageFields(db: Db): Db {
  return {
    version: db.version,
    destinations: db.destinations.map((d) => ({
      ...d,
      image: "",
      itineraryPdf: sanitizeItineraryPdf(d.itineraryPdf),
    })),
    packages: db.packages.map((p) => ({ ...p, image: "", gallery: [] })),
    cities: db.cities.map((c) => ({ ...c, image: "" })),
    enquiries: db.enquiries,
    reviews: db.reviews.map((r) => ({ ...r, images: [] })),
    forms: db.forms,
    settings: { ...db.settings, seo: { ...db.settings.seo, image: "" } },
    sales: db.sales,
    payments: db.payments,
    confirmedClients: db.confirmedClients,
  };
}

/**
 * Attaches the verified Cloudflare R2 URLs from the demo catalogue to known demo
 * records. Stored image values are never reused; anything outside the catalogue
 * keeps an empty image so the UI renders a placeholder.
 */
export function attachDemoR2Images(db: Db): Db {
  return {
    ...db,
    destinations: db.destinations.map((d) => ({
      ...d,
      image: destinationR2Images[d.slug] ?? "",
    })),
    packages: db.packages.map((p) => {
      const media = packageR2Images[p.slug];
      return { ...p, image: media?.image ?? "", gallery: media ? [...media.gallery] : [] };
    }),
    cities: db.cities.map((c) => ({ ...c, image: cityR2Images[c.slug] ?? "" })),
    reviews: db.reviews.map((r) => ({
      ...r,
      images: reviewR2Images[r.id] ? [...(reviewR2Images[r.id] ?? [])] : [],
    })),
    settings: { ...db.settings, seo: { ...db.settings.seo, image: img("hero") } },
  };
}

function toForm(seed: SeedForm, page: SeedPage | undefined): FormSetting {
  const last = page?.sections.at(-1);
  const text = (key: string) => {
    const f = last?.fields.find((x) => x.key === key);
    return typeof f?.value === "string" ? f.value : "";
  };
  const name = page?.name ?? seed.key;
  return {
    id: seed.key,
    name: `${name} enquiry`,
    usedOn: page?.path ?? "",
    heading: text("heading") || `${name} enquiry`,
    description: text("description"),
    fields: seed.fields.map((f) => ({
      ...f,
      options:
        f.options.length === 0 && f.kind === "select" && /destination/i.test(f.key)
          ? rawDestinations.map((d) => d.name)
          : f.options.length === 0 && f.key === "departureCity"
            ? rawCities.map((c) => c.name)
            : f.options,
    })),
    submitLabel: seed.submit,
    successMessage: "Thank you. Your enquiry has been noted and a planner will be in touch.",
    popupEnabled: true,
    popupHeading: text("heading"),
    popupDescription: text("description"),
    active: true,
  };
}

const generalForm: FormSetting = {
  id: "general",
  name: "General enquiry",
  usedOn: "/plan, /contact, package pages",
  heading: "Tell us the dream. We'll draw the map.",
  description:
    "Share a few details and our planners will shape an itinerary around you — hotels, flights, sightseeing and forex included.",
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
      key: "phone",
      label: "Phone",
      kind: "input",
      placeholder: "Mobile number",
      help: "",
      required: true,
      options: [],
    },
    {
      key: "email",
      label: "Email",
      kind: "input",
      placeholder: "you@email.com",
      help: "",
      required: false,
      options: [],
    },
    {
      key: "destination",
      label: "Destination",
      kind: "select",
      placeholder: "Not sure yet",
      help: "",
      required: false,
      options: rawDestinations.map((d) => d.name),
    },
    {
      key: "dates",
      label: "Preferred dates",
      kind: "input",
      placeholder: "",
      help: "",
      required: false,
      options: [],
    },
    {
      key: "travellers",
      label: "Travellers",
      kind: "input",
      placeholder: "2",
      help: "",
      required: false,
      options: [],
    },
    {
      key: "budget",
      label: "Budget per person",
      kind: "select",
      placeholder: "",
      help: "",
      required: false,
      options: ["Under ₹40,000", "₹40,000 – ₹1,00,000", "Above ₹1,00,000", "Flexible"],
    },
    {
      key: "message",
      label: "Requirements",
      kind: "textarea",
      placeholder: "Hotels, special occasions, departure city…",
      help: "",
      required: false,
      options: [],
    },
  ],
  submitLabel: "Send enquiry",
  successMessage: "Thank you! For a quick reply, please call or WhatsApp us.",
  popupEnabled: true,
  popupHeading: "A journey shaped around you.",
  popupDescription:
    "Tell us what inspires you, and we'll help turn the idea into a trip worth remembering.",
  active: true,
};

interface SampleSpec {
  type: EnquiryType;
  name: string;
  dest: string;
  pkg?: string;
  date: string;
  status: EnquiryStatus;
  fields: [string, string][];
  message: string;
  followUp?: string;
  note?: string;
}

// Demonstration records only. Names, numbers and addresses are placeholders, not customers.
const sampleSpecs: SampleSpec[] = [
  {
    type: "Package enquiry",
    name: "Sample Traveller 01",
    dest: "dubai",
    pkg: "dubai-abu-dhabi-group-tour",
    date: "12-12",
    status: "New",
    fields: [
      ["Travellers", "4"],
      ["Preferred dates", "February 2027"],
      ["Budget per person", "Above ₹1,00,000"],
    ],
    message: "Sample message: interested in the 15 Feb group departure from Mumbai.",
  },
  {
    type: "Honeymoon",
    name: "Sample Traveller 02",
    dest: "maldives",
    date: "12-11",
    status: "New",
    fields: [
      ["Travel month", "January 2027"],
      ["Trip duration", "4–5 nights"],
      ["Number of travellers", "2"],
      ["Occasion", "Honeymoon"],
      ["Room preference", "Water villa"],
    ],
    message: "Sample message: looking for a water villa stay.",
  },
  {
    type: "Custom trip",
    name: "Sample Traveller 03",
    dest: "kashmir",
    date: "12-10",
    status: "Contacted",
    fields: [
      ["Preferred dates", "April 2027"],
      ["Travellers", "6"],
      ["Budget per person", "₹40,000 – ₹1,00,000"],
    ],
    message: "Sample message: family of six, houseboat stay preferred.",
    note: "Sample note: shared two itinerary options on WhatsApp.",
  },
  {
    type: "Corporate",
    name: "Sample Traveller 04",
    dest: "thailand",
    date: "12-09",
    status: "Follow-up",
    fields: [
      ["Company name", "Sample Company Pvt Ltd"],
      ["Event type", "Incentive travel"],
      ["Travel month", "March 2027"],
      ["Number of delegates", "40"],
      ["Duration (days)", "4"],
      ["Budget range", "₹15–30 lakh"],
    ],
    message: "Sample message: incentive trip for the sales team.",
    followUp: "2026-12-16",
    note: "Sample note: waiting for final delegate count.",
  },
  {
    type: "Callback",
    name: "Sample Traveller 05",
    dest: "",
    date: "12-08",
    status: "Contacted",
    fields: [],
    message: "",
  },
  {
    type: "Family",
    name: "Sample Traveller 06",
    dest: "kerala",
    pkg: "kerala-gods-own-country",
    date: "12-07",
    status: "Converted",
    fields: [
      ["Travel month", "December 2026"],
      ["Number of adults", "4"],
      ["Number of children", "2"],
      ["Children’s ages", "6, 9"],
      ["Departure city", "Mumbai"],
    ],
    message: "Sample message: New Year departure with houseboat night.",
    note: "Sample note: advance received, vouchers pending.",
  },
  {
    type: "Group",
    name: "Sample Traveller 07",
    dest: "dubai",
    pkg: "dubai-abu-dhabi-group-tour",
    date: "12-05",
    status: "Follow-up",
    fields: [
      ["Group type", "Friends"],
      ["Number of travellers", "12"],
      ["Preferred travel month", "February 2027"],
      ["Departure city", "Pune"],
    ],
    message: "Sample message: can the group join from Pune?",
    followUp: "2026-12-15",
  },
  {
    type: "Adventure",
    name: "Sample Traveller 08",
    dest: "thailand",
    pkg: "thailand-island-hopper",
    date: "12-03",
    status: "New",
    fields: [
      ["Travel month", "February 2027"],
      ["Number of travellers", "3"],
      ["Departure city", "Bengaluru"],
    ],
    message: "Sample message: would like an extra night in Krabi.",
  },
  {
    type: "Luxury",
    name: "Sample Traveller 09",
    dest: "switzerland",
    pkg: "swiss-alpine-romance",
    date: "11-29",
    status: "Contacted",
    fields: [
      ["Travel month", "June 2027"],
      ["Number of travellers", "2"],
      ["Accommodation preference", "5-star"],
    ],
    message: "Sample message: first-class rail and lake-view rooms.",
  },
  {
    type: "Contact",
    name: "Sample Traveller 10",
    dest: "rajasthan",
    date: "11-26",
    status: "Closed",
    fields: [],
    message: "Sample message: asked about Khatu Shyam Ji weekend dates.",
  },
  {
    type: "Package enquiry",
    name: "Sample Traveller 11",
    dest: "andaman",
    pkg: "andaman-blue-escape",
    date: "11-22",
    status: "Converted",
    fields: [
      ["Travellers", "5"],
      ["Preferred dates", "January 2027"],
    ],
    message: "Sample message: three generations travelling, slow pace please.",
  },
  {
    type: "Custom trip",
    name: "Sample Traveller 12",
    dest: "bali",
    date: "11-18",
    status: "Closed",
    fields: [
      ["Preferred dates", "May 2027"],
      ["Travellers", "2"],
      ["Budget per person", "Flexible"],
    ],
    message: "Sample message: comparing Bali and Thailand for an anniversary.",
  },
];

function sampleEnquiries(): Enquiry[] {
  return sampleSpecs.map((s, i) => {
    const n = String(i + 1).padStart(2, "0");
    return {
      id: `ENQ-${1012 - i}`,
      sample: true,
      type: s.type,
      name: s.name,
      phone: `+91 90000 000${n}`,
      email: `traveller${n}@example.com`,
      destinationId: s.dest,
      customDestination: "",
      packageId: s.pkg ?? "",
      departureCityId: "",
      submittedAt: day(s.date, i % 2 ? "11:15" : "16:40"),
      status: s.status,
      fields: s.fields.map(([label, value]) => ({ label, value })),
      message: s.message,
      notes: s.note ? [{ id: `note-${n}`, text: s.note, at: day(s.date, "18:00") }] : [],
      followUpDate: s.followUp ?? "",
    };
  });
}

/** Starting demo dataset without image values; the store attaches R2 URLs via `attachDemoR2Images`. */
export function createSeed(): Db {
  const updated = day("12-01");
  // The three newest website stories start as "pending" so moderation has something to act on.
  const pendingIds = [...rawReviews]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 3)
    .map((r) => r.id);

  return {
    version: 1,
    destinations: rawDestinations.map((d) => ({
      id: d.slug,
      slug: d.slug,
      name: d.name,
      country: d.country,
      region: d.region === "domestic" ? "domestic" : "international",
      mood: d.mood,
      description: d.blurb,
      bestTime: d.bestTime,
      image: "",
      status: "published",
      seoTitle: `${d.name} tour packages — Dream Planet`,
      seoDescription: d.blurb,
      updatedAt: updated,
    })),
    packages: rawPackages.map((p) => ({
      id: p.slug,
      slug: p.slug,
      title: p.title,
      destinationId: p.destination,
      category: p.category,
      summary: p.summary,
      image: "",
      gallery: [],
      price: p.price,
      priceNote: p.priceNote,
      days: p.days,
      nights: p.nights,
      popularity: p.popularity,
      signature: p.fromItinerary === true,
      highlights: p.highlights,
      itinerary: p.itinerary,
      inclusions: p.inclusions,
      exclusions: p.exclusions,
      info: p.info,
      departureCityIds: p.departures,
      status: "published",
      visible: true,
      updatedAt: updated,
    })),
    cities: rawCities.map((c) => ({
      id: c.slug,
      slug: c.slug,
      name: c.name,
      code: c.code,
      landmark: c.landmark,
      image: "",
      active: true,
      updatedAt: updated,
    })),
    enquiries: sampleEnquiries(),
    reviews: rawReviews.map((r) => ({
      id: r.id,
      name: r.name,
      rating: r.rating,
      title: r.title,
      text: r.text,
      destinationId: r.destination,
      customDestination: "",
      images: [],
      createdAt: r.createdAt,
      status: pendingIds.includes(r.id) ? "pending" : "published",
      featured: r.rating === 5 && !pendingIds.includes(r.id) && r.images.length > 1,
    })),
    forms: [
      generalForm,
      ...experienceSeedForms.map((f) =>
        toForm(
          f,
          experienceSeedPages.find((p) => p.id === f.key),
        ),
      ),
    ],
    settings: {
      business: {
        name: "Dream Planet Travel Agency",
        tagline: "Travel for your soul",
        phone: "8390880831",
        otherPhones: "8983269562, 8850796538",
        email: "info@dreamplanettravel.in",
        address:
          "Unique Empire, Shop No. 16, Tirupati Nagar Phase No. 1, Virar West – 401303, Maharashtra",
        whatsapp: "918390880831",
        website: "www.dreamplanettravel.in",
      },
      social: { instagram: "", facebook: "", youtube: "", other: [] },
      seo: {
        title: "Dream Planet — Travel for your soul | Tours & Holidays",
        description:
          "Cinematic journeys to Kashmir, Maldives, Bali, Dubai, Kerala and more. Group tours, corporate travel and customised holidays.",
        image: "",
      },
      website: {
        headerCtaLabel: "Plan Your Trip",
        headerCtaLink: "/plan",
        headerPhone: "8390880831",
        footerDescription:
          "Domestic and international journeys, planned personally from Virar West — so you can simply travel.",
        footerCopyright: "© 2026 Dream Planet Travel Agency · www.dreamplanettravel.in",
        services: [
          "Domestic & International Tours",
          "Group Tours",
          "Corporate Tours",
          "Customized Holidays",
          "Flight & Travel Ticketing",
          "Forex",
        ],
        popupEnabled: true,
        popupDelaySeconds: 8,
        popupHeading: "A journey shaped around you.",
        popupDescription:
          "Tell us what inspires you, and we'll help turn the idea into a trip worth remembering.",
      },
    },
    sales: [
      {
        id: "SALE-001",
        customerName: "Sample Traveller 06",
        phone: "+91 90000 00006",
        packageName: "Kerala — God's Own Country",
        destination: "Kerala",
        travelDate: "2027-01-12",
        travellers: 6,
        saleAmount: 285000,
        advanceAmount: 100000,
        remainingAmount: 185000,
        saleDate: "2026-12-07",
        source: "Website enquiry",
        notes: "Demonstration sale record",
        paymentStatus: "Partially Paid",
      },
      {
        id: "SALE-002",
        customerName: "Sample Traveller 11",
        phone: "+91 90000 00011",
        packageName: "Andaman Blue Escape",
        destination: "Andaman",
        travelDate: "2027-01-24",
        travellers: 5,
        saleAmount: 240000,
        advanceAmount: 240000,
        remainingAmount: 0,
        saleDate: "2026-11-22",
        source: "Referral",
        notes: "Demonstration sale record",
        paymentStatus: "Paid",
      },
    ],
    payments: [
      {
        id: "PAY-001",
        customerName: "Sample Traveller 06",
        phone: "+91 90000 00006",
        packageName: "Kerala — God's Own Country",
        totalAmount: 285000,
        amountPaid: 100000,
        remainingAmount: 185000,
        paymentDate: "2026-12-07",
        method: "Bank transfer",
        reference: "DEMO-2607",
        status: "Partially Paid",
        notes: "Advance recorded for planning",
        history: [
          {
            id: "H-001",
            amount: 100000,
            date: "2026-12-07",
            method: "Bank transfer",
            reference: "DEMO-2607",
          },
        ],
      },
    ],
    confirmedClients: [
      {
        id: "CLIENT-001",
        fullName: "Sample Traveller 06",
        phone: "+91 90000 00006",
        email: "traveller06@example.com",
        address: "Demo address",
        travellers: 6,
        emergencyContact: "+91 90000 11106",
        packageName: "Kerala — God's Own Country",
        destination: "Kerala",
        departureCity: "Mumbai",
        startDate: "2027-01-12",
        endDate: "2027-01-18",
        days: 7,
        nights: 6,
        hotel: "Confirmed hotels listed in itinerary",
        transport: "AC coach",
        pickup: "Mumbai airport",
        inclusions: "Hotels, breakfast, transfers, sightseeing",
        exclusions: "Flights, personal expenses",
        specialInstructions: "Provide vegetarian meal options",
        notes: "Demonstration confirmed-tour record",
        totalAmount: 285000,
        advanceReceived: 100000,
        remainingAmount: 185000,
        paymentStatus: "Partially Paid",
        documents: [{ id: "DOC-001", name: "Kerala itinerary.pdf", kind: "Itinerary" }],
      },
    ],
  };
}

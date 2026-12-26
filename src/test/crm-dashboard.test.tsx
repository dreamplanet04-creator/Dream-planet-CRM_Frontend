import type { ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Pretend the CRM has Firebase configured so the dashboard reads the Dream Planet
// API. The demo-mode tests flip the flag off to exercise the browser store.
const auth = vi.hoisted(() => ({ enabled: true }));

vi.mock("@/lib/crm/auth", () => ({
  isFirebaseAuthEnabled: () => auth.enabled,
  onSessionEnded: () => () => {},
}));

// The cards link to the list screens. Plain anchors keep this test router-free and
// let the deep links be asserted as real hrefs.
vi.mock("@tanstack/react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-router")>();
  const { createElement } = await import("react");
  type LinkProps = {
    to: string;
    params?: Record<string, string>;
    search?: Record<string, string>;
    children?: ReactNode;
    [key: string]: unknown;
  };
  const Link = ({ to, params, search, children, ...rest }: LinkProps) => {
    const path = to.replace(/\$(\w+)/g, (_, key: string) => params?.[key] ?? "");
    const query = search ? `?${new URLSearchParams(search).toString()}` : "";
    return createElement("a", { href: `${path}${query}`, ...rest }, children);
  };
  return { ...actual, Link };
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const ok = (data: unknown) => jsonResponse({ success: true, data });

/**
 * API fixtures whose figures differ from the demo seed: 2 destinations (1
 * published), 2 packages (1 published, 1 signature), 4 enquiries (2 New), 3
 * reviews (2 pending), one 200000 sale with one receipt against it (so the
 * booking is partially paid) and one confirmed client.
 */
const DESTINATIONS = [
  {
    slug: "kashmir",
    name: "Kashmir",
    region: "domestic",
    country: "India",
    image: "",
    mood: "Paradise on earth",
    blurb: "Dal lake and gardens.",
    bestTime: "Mar – Oct",
    published: true,
    updatedAt: "2026-02-01T00:00:00.000Z",
  },
  {
    slug: "ladakh",
    name: "Ladakh",
    region: "domestic",
    country: "India",
    image: "",
    mood: "High passes",
    blurb: "Pangong and Nubra.",
    bestTime: "Jun – Sep",
    published: false,
    updatedAt: "2026-02-02T00:00:00.000Z",
  },
];

const PACKAGES = [
  {
    slug: "kashmir-delight",
    title: "Kashmir Delight",
    destination: "kashmir",
    image: "",
    gallery: [],
    nights: 4,
    days: 5,
    price: 80000,
    priceNote: "",
    category: "Honeymoon",
    popularity: 90,
    summary: "Dal lake and gardens.",
    highlights: [],
    itinerary: [],
    inclusions: [],
    exclusions: [],
    info: [],
    fromItinerary: true,
    published: true,
    updatedAt: "2026-02-03T00:00:00.000Z",
  },
  {
    slug: "ladakh-roadtrip",
    title: "Ladakh Roadtrip",
    destination: "ladakh",
    image: "",
    gallery: [],
    nights: 6,
    days: 7,
    price: 95000,
    priceNote: "",
    category: "Adventure",
    popularity: 70,
    summary: "Leh to Pangong.",
    highlights: [],
    itinerary: [],
    inclusions: [],
    exclusions: [],
    info: [],
    published: false,
    updatedAt: "2026-02-04T00:00:00.000Z",
  },
];

const enquiry = (id: string, name: string, status: string, submittedAt: string) => ({
  id,
  type: "Package enquiry",
  name,
  phone: "+91 90000 00001",
  email: `${id}@example.test`,
  destinationId: "kashmir",
  packageId: "kashmir-delight",
  status,
  fields: [],
  message: "Planning a trip.",
  notes: [],
  followUpDate: "",
  submittedAt,
});

const ENQUIRIES = [
  enquiry("enq-101", "Asha Rao", "New", "2026-02-01T09:00:00.000Z"),
  enquiry("enq-102", "Vikram Shah", "New", "2026-02-02T09:00:00.000Z"),
  enquiry("enq-103", "Meera Iyer", "Contacted", "2026-01-28T09:00:00.000Z"),
  enquiry("enq-104", "Rahul Nair", "Closed", "2026-01-20T09:00:00.000Z"),
];

const review = (id: string, name: string, status: string, createdAt: string) => ({
  id,
  name,
  rating: 5,
  title: "Wonderful trip",
  text: "Loved every day of it.",
  destinationId: "kashmir",
  images: [],
  status,
  featured: false,
  createdAt,
});

const REVIEWS = [
  review("rev-201", "Neha", "pending", "2026-02-05T09:00:00.000Z"),
  review("rev-202", "Arjun", "pending", "2026-02-06T09:00:00.000Z"),
  review("rev-203", "Priya", "published", "2026-02-07T09:00:00.000Z"),
];

const SALES = [
  {
    id: "sale-301",
    customerName: "Rohit Verma",
    phone: "+91 90000 00002",
    packageId: "kashmir-delight",
    travelDate: "2026-03-10",
    travellers: 2,
    saleAmount: 200000,
    advanceAmount: 50000,
    remainingAmount: 150000,
    saleDate: "2026-02-08",
    source: "Website",
    notes: "",
    paymentStatus: "Partially Paid",
  },
];

/** One receipt against sale-301: 50000 advance + 10000 receipt leaves a balance. */
const PAYMENTS = [
  {
    id: "pay-401",
    saleId: "sale-301",
    amount: 10000,
    method: "UPI",
    paymentDate: "2026-02-09",
    reference: "UPI-0001",
    notes: "",
  },
];

const CONFIRMED_CLIENTS = [
  {
    id: "client-501",
    fullName: "Rohit Verma",
    phone: "+91 90000 00002",
    email: "rohit@example.test",
    address: "Pune",
    travellers: 2,
    emergencyContact: "",
    packageId: "kashmir-delight",
    departureCity: "Pune",
    startDate: "2026-03-10",
    endDate: "2026-03-15",
    days: 5,
    nights: 4,
    hotel: "",
    transport: "",
    pickup: "",
    inclusions: "",
    exclusions: "",
    specialInstructions: "",
    notes: "",
    totalAmount: 200000,
    advanceReceived: 60000,
    remainingAmount: 140000,
    paymentStatus: "Partially Paid",
    documents: [],
  },
];

/** Serves every catalog the dashboard reads; the media library is empty. */
function apiRoutes(
  rows: Record<string, unknown[]> = {
    "/crm/destinations": DESTINATIONS,
    "/crm/packages": PACKAGES,
    "/crm/enquiries": ENQUIRIES,
    "/crm/reviews": REVIEWS,
    "/crm/sales": SALES,
    "/crm/payments": PAYMENTS,
    "/crm/confirmed-clients": CONFIRMED_CLIENTS,
    "/crm/media": [],
  },
) {
  return async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    const path = Object.keys(rows).find((candidate) => url.endsWith(candidate));
    if (!path) throw new Error(`Unexpected request ${url}`);
    return ok(rows[path]);
  };
}

/** The metric value printed between a stat card's label and its note. */
const stat = (label: string) => {
  const labelEl = screen.getByText(label, { selector: "p" });
  return labelEl.parentElement?.parentElement?.querySelectorAll("p")[1]?.textContent ?? "";
};

describe("DashboardPage (API mode)", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    auth.enabled = true;
    vi.resetModules();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function prepareToken(): Promise<void> {
    const { setTokenProvider } = await import("@/lib/crm/api-client");
    setTokenProvider(async () => "id-token");
  }

  async function renderPage(): Promise<void> {
    const { DashboardPage } = await import("@/components/crm/dashboard");
    render(<DashboardPage />);
  }

  it("shows loading, then the figures read from the API instead of the demo seed", async () => {
    await prepareToken();
    fetchMock.mockImplementation(apiRoutes());
    const { createSeed } = await import("@/lib/crm/seed");
    const seed = createSeed();

    await renderPage();

    expect(screen.getByRole("status")).toHaveTextContent("Loading the dashboard");

    expect(await screen.findByText("Total destinations")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText(/read live from the Dream Planet API/)).toBeInTheDocument();

    expect(stat("Total destinations")).toBe("2");
    expect(screen.getByText("1 published on the website")).toBeInTheDocument();
    expect(stat("Total packages")).toBe("2");
    expect(screen.getByText("1 signature itineraries")).toBeInTheDocument();
    expect(stat("Published packages")).toBe("1");
    expect(screen.getByText("1 in draft")).toBeInTheDocument();
    expect(stat("Total enquiries")).toBe("4");
    expect(stat("New enquiries")).toBe("2");
    expect(stat("Pending reviews")).toBe("2");
    expect(stat("Total sales")).toBe("₹2,00,000");
    expect(stat("Pending payments")).toBe("1");
    expect(stat("Confirmed clients")).toBe("1");

    // The live figures never match the browser's demo seed by accident.
    expect(stat("Total destinations")).not.toBe(String(seed.destinations.length));
    expect(stat("Total enquiries")).not.toBe(String(seed.enquiries.length));

    // Recent enquiries are listed newest first, with each record's API id.
    const recent = screen.getAllByText(/^enq-10\d$/);
    expect(recent.map((node) => node.textContent)).toEqual([
      "enq-102",
      "enq-101",
      "enq-103",
      "enq-104",
    ]);
    expect(recent[0]?.parentElement).toHaveTextContent("Vikram Shah");
  });

  it("deep links its cards to the filtered list screens and recent records", async () => {
    await prepareToken();
    fetchMock.mockImplementation(apiRoutes());

    await renderPage();
    expect(await screen.findByText("Total destinations")).toBeInTheDocument();

    expect(screen.getByLabelText("Open destinations")).toHaveAttribute("href", "/destinations");
    expect(screen.getByLabelText("Open packages")).toHaveAttribute("href", "/packages");
    expect(screen.getByLabelText("Open published packages")).toHaveAttribute(
      "href",
      "/packages?status=published",
    );
    expect(screen.getByLabelText("Open enquiries")).toHaveAttribute("href", "/enquiries");
    expect(screen.getByLabelText("Open new enquiries")).toHaveAttribute(
      "href",
      "/enquiries?status=New",
    );
    expect(screen.getByLabelText("Open pending reviews")).toHaveAttribute(
      "href",
      "/reviews?status=pending",
    );
    expect(screen.getByLabelText("Open sales")).toHaveAttribute("href", "/sales");
    expect(screen.getByLabelText("Open payments")).toHaveAttribute("href", "/payments");
    expect(screen.getByLabelText("Open confirmed clients")).toHaveAttribute(
      "href",
      "/confirmed-clients",
    );
    // A recent enquiry opens that enquiry in the Enquiries screen.
    expect(screen.getByText("Asha Rao").closest("a")).toHaveAttribute(
      "href",
      "/enquiries?view=enq-101",
    );
    // Quick actions send the admin straight to the matching filtered list.
    expect(screen.getByRole("link", { name: /Moderate pending reviews/ })).toHaveAttribute(
      "href",
      "/reviews?status=pending",
    );
    expect(screen.getByRole("link", { name: /Follow up on new enquiries/ })).toHaveAttribute(
      "href",
      "/enquiries?status=New",
    );
    // Popular packages open their editor by id.
    expect(screen.getByRole("link", { name: /Kashmir Delight/ })).toHaveAttribute(
      "href",
      "/packages/kashmir-delight",
    );
  });

  it("shows the API failure and recovers when the admin retries", async () => {
    await prepareToken();
    let failing = true;
    const routes = apiRoutes();
    fetchMock.mockImplementation(async (input) => {
      if (failing) {
        return jsonResponse(
          {
            success: false,
            error: { code: "INTERNAL_ERROR", message: "Firestore is unavailable." },
          },
          500,
        );
      }
      return routes(input);
    });

    await renderPage();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Dashboard couldn't be loaded");
    expect(alert).toHaveTextContent("Firestore is unavailable.");
    // No demo figures are shown while the API is configured but failing.
    expect(screen.queryByText("Total destinations")).not.toBeInTheDocument();

    failing = false;
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));

    expect(await screen.findByText("Total destinations")).toBeInTheDocument();
    expect(stat("Total destinations")).toBe("2");
    expect(stat("Total sales")).toBe("₹2,00,000");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("DashboardPage (demo mode)", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    auth.enabled = false;
    vi.resetModules();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reads the browser's demo store and never calls the API", async () => {
    const { createSeed } = await import("@/lib/crm/seed");
    const seed = createSeed();
    const { DashboardPage } = await import("@/components/crm/dashboard");

    render(<DashboardPage />);

    expect(await screen.findByText("Total destinations")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    expect(screen.getByText(/sample records stored in this browser/)).toBeInTheDocument();
    expect(stat("Total destinations")).toBe(String(seed.destinations.length));
    expect(stat("Total enquiries")).toBe(String(seed.enquiries.length));
    expect(stat("Pending reviews")).toBe(
      String(seed.reviews.filter((item) => item.status === "pending").length),
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});




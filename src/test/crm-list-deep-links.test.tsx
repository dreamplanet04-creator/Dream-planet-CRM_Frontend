import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ListSearch } from "@/lib/crm/list-search";
import { routeTree } from "@/routeTree.gen";

// Pretend the CRM has Firebase configured so the managers talk to the Dream Planet
// API, exactly as they do when a deep link is opened in the browser.
vi.mock("@/lib/crm/auth", () => ({
  isFirebaseAuthEnabled: () => true,
  onSessionEnded: () => () => {},
}));

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const ok = (data: unknown) => jsonResponse({ success: true, data });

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
    published: true,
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

const ENQUIRIES = [
  {
    id: "enq-001",
    type: "Package enquiry",
    name: "Asha Rao",
    phone: "+91 98765 43210",
    email: "asha@example.test",
    destinationId: "kashmir",
    packageId: "",
    status: "New",
    fields: [],
    message: "Looking for a March trip.",
    notes: [],
    followUpDate: "",
    submittedAt: "2026-02-01T09:00:00.000Z",
  },
  {
    id: "enq-002",
    type: "Package enquiry",
    name: "Meera Iyer",
    phone: "+91 98765 43211",
    email: "meera@example.test",
    destinationId: "ladakh",
    packageId: "",
    status: "New",
    fields: [],
    message: "Honeymoon in the mountains.",
    notes: [],
    followUpDate: "",
    submittedAt: "2026-02-02T09:00:00.000Z",
  },
  {
    id: "enq-003",
    type: "General enquiry",
    name: "Vikram Shah",
    phone: "+91 98765 43212",
    email: "vikram@example.test",
    destinationId: "",
    packageId: "",
    status: "Contacted",
    fields: [],
    message: "Wants a call back.",
    notes: [],
    followUpDate: "",
    submittedAt: "2026-02-03T09:00:00.000Z",
  },
];

const REVIEWS = [
  {
    id: "rev-001",
    name: "Neha Kulkarni",
    rating: 5,
    title: "A week in paradise",
    text: "Dal Lake at sunrise was unforgettable.",
    destinationId: "kashmir",
    images: [],
    status: "pending",
    featured: false,
    createdAt: "2026-02-01T09:00:00.000Z",
  },
  {
    id: "rev-002",
    name: "Arjun Mehta",
    rating: 4,
    title: "Great guides",
    text: "The Leh drive was long but worth it.",
    destinationId: "ladakh",
    images: [],
    status: "published",
    featured: true,
    createdAt: "2026-02-02T09:00:00.000Z",
  },
];

/** Serves every catalog the three list screens read. */
function apiRoutes() {
  return async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    if (url.endsWith("/crm/media")) return ok([]);
    if (url.endsWith("/crm/destinations")) return ok(DESTINATIONS);
    if (url.endsWith("/crm/departure-cities")) return ok([]);
    if (url.endsWith("/crm/packages")) return ok(PACKAGES);
    if (url.endsWith("/crm/enquiries")) return ok(ENQUIRIES);
    if (url.endsWith("/crm/reviews")) return ok(REVIEWS);
    if (url.endsWith("/crm/confirmed-clients")) return ok([]);
    throw new Error(`Unexpected request ${url}`);
  };
}

describe("List screen deep links", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.resetModules();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function prepare(): Promise<void> {
    const { setTokenProvider } = await import("@/lib/crm/api-client");
    setTokenProvider(async () => "id-token");
    fetchMock.mockImplementation(apiRoutes());
  }

  async function renderEnquiries(
    search?: ListSearch,
    setSearch?: (patch: ListSearch) => void,
  ): Promise<void> {
    const { EnquiriesManager } = await import("@/components/crm/crud-modules");
    render(<EnquiriesManager search={search} setSearch={setSearch} />);
  }

  async function renderReviews(
    search?: ListSearch,
    setSearch?: (patch: ListSearch) => void,
  ): Promise<void> {
    const { ReviewsManager } = await import("@/components/crm/crud-modules");
    render(<ReviewsManager search={search} setSearch={setSearch} />);
  }

  async function renderPackages(
    search?: ListSearch,
    setSearch?: (patch: ListSearch) => void,
  ): Promise<void> {
    const { PackagesManager } = await import("@/components/crm/crud-modules");
    render(<PackagesManager search={search} setSearch={setSearch} />);
  }

  describe("Enquiries", () => {
    it("applies the status filter carried by a /enquiries?status= card link", async () => {
      await prepare();

      await renderEnquiries({ status: "New" });

      // The New enquiries card deep links here: only those two rows are listed.
      expect(await screen.findByText("Asha Rao")).toBeInTheDocument();
      expect(screen.getByText("Meera Iyer")).toBeInTheDocument();
      expect(screen.queryByText("Vikram Shah")).not.toBeInTheDocument();
    });

    it("applies the search text carried by a global search hit", async () => {
      await prepare();

      await renderEnquiries({ q: "vikram" });

      expect(await screen.findByText("Vikram Shah")).toBeInTheDocument();
      expect(screen.queryByText("Asha Rao")).not.toBeInTheDocument();
    });

    it("opens the enquiry a ?view= link points at", async () => {
      await prepare();

      await renderEnquiries({ view: "enq-002" });

      const dialog = await screen.findByRole("dialog");
      expect(within(dialog).getByRole("heading", { name: "Edit enquiry" })).toBeInTheDocument();
      // The editor is seeded with that enquiry, not the first row.
      expect(within(dialog).getByDisplayValue("Meera Iyer")).toBeInTheDocument();
    });

    it("ignores a ?view= link whose enquiry is gone", async () => {
      await prepare();

      await renderEnquiries({ view: "enq-ghost" });

      expect(await screen.findByText("Asha Rao")).toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("writes search, filter, editor and new-record changes back to the URL", async () => {
      await prepare();
      const setSearch = vi.fn();

      await renderEnquiries({}, setSearch);

      const row = (await screen.findByText("Asha Rao")).closest("tr");
      fireEvent.click(within(row as HTMLElement).getByRole("button", { name: "Edit" }));
      expect(setSearch).toHaveBeenLastCalledWith({ view: "enq-001" });

      fireEvent.click(screen.getByRole("button", { name: /add enquiry/i }));
      expect(setSearch).toHaveBeenLastCalledWith({ view: "new" });

      fireEvent.change(screen.getByLabelText("Search enquiries"), { target: { value: "asha" } });
      expect(setSearch).toHaveBeenLastCalledWith({ q: "asha" });
    });

    it("keeps filtering locally when the manager is rendered without URL state", async () => {
      await prepare();

      await renderEnquiries();

      expect(await screen.findByText("Asha Rao")).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText("Search enquiries"), { target: { value: "vikram" } });

      expect(screen.queryByText("Asha Rao")).not.toBeInTheDocument();
      expect(screen.getByText("Vikram Shah")).toBeInTheDocument();
    });
  });

  describe("Reviews", () => {
    it("applies the pending filter carried by a dashboard or sidebar link", async () => {
      await prepare();

      await renderReviews({ status: "pending" });

      expect(await screen.findByText("Neha Kulkarni")).toBeInTheDocument();
      expect(screen.queryByText("Arjun Mehta")).not.toBeInTheDocument();
    });

    it("opens the review a ?view= link points at", async () => {
      await prepare();

      await renderReviews({ view: "rev-001" });

      const dialog = await screen.findByRole("dialog");
      expect(within(dialog).getByRole("heading", { name: "Edit review" })).toBeInTheDocument();
      expect(within(dialog).getByDisplayValue("Neha Kulkarni")).toBeInTheDocument();
    });

    it("opens a blank editor for ?view=new and patches the URL on search", async () => {
      await prepare();
      const setSearch = vi.fn();

      await renderReviews({ view: "new" }, setSearch);

      const dialog = await screen.findByRole("dialog");
      expect(within(dialog).getByRole("heading", { name: "Add review" })).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText("Search reviews"), { target: { value: "arjun" } });
      expect(setSearch).toHaveBeenLastCalledWith({ q: "arjun" });
    });
  });

  describe("Packages", () => {
    it("applies the published filter carried by the dashboard card", async () => {
      await prepare();

      await renderPackages({ status: "published" });

      expect(await screen.findByText("Kashmir Delight")).toBeInTheDocument();
      expect(screen.queryByText("Ladakh Roadtrip")).not.toBeInTheDocument();
    });

    it("opens the package a slug-based link points at", async () => {
      await prepare();

      await renderPackages({ view: "kashmir-delight" });

      const dialog = await screen.findByRole("dialog");
      expect(within(dialog).getByRole("heading", { name: "Edit package" })).toBeInTheDocument();
      expect(within(dialog).getByDisplayValue("Kashmir Delight")).toBeInTheDocument();
    });

    it("opens a blank editor for ?view=new and patches the URL on search", async () => {
      await prepare();
      const setSearch = vi.fn();

      await renderPackages({ view: "new" }, setSearch);

      const dialog = await screen.findByRole("dialog");
      expect(within(dialog).getByRole("heading", { name: "Add package" })).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText("Search packages"), { target: { value: "ladakh" } });
      expect(setSearch).toHaveBeenLastCalledWith({ q: "ladakh" });
    });
  });
});

describe("List route search params", () => {
  const router = () => createRouter({ routeTree, context: { queryClient: new QueryClient() } });

  it("validates the search params the deep links rely on", () => {
    const enquiries = router().matchRoutes("/enquiries", { status: "New", view: "enq-101" });
    expect(enquiries.at(-1)?.routeId).toBe("/_crm/enquiries");
    expect(enquiries.at(-1)?.search).toEqual({ status: "New", view: "enq-101" });

    const reviews = router().matchRoutes("/reviews", { status: "pending" });
    expect(reviews.at(-1)?.routeId).toBe("/_crm/reviews");
    expect(reviews.at(-1)?.search).toEqual({ status: "pending" });

    const packages = router().matchRoutes("/packages", { status: "published", q: "kashmir" });
    expect(packages.at(-1)?.routeId).toBe("/_crm/packages");
    expect(packages.at(-1)?.search).toEqual({ status: "published", q: "kashmir" });
  });

  it("keeps the page number alongside a deep link filter", () => {
    const page = router().matchRoutes("/packages", { status: "published", page: 2 }).at(-1);

    // `listSearchSchema` validates `page` as a number for the list screens' pagination.
    expect(page?.search).toEqual({ status: "published", page: 2 });
  });
});


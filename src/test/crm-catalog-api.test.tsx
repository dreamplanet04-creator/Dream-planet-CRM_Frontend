import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createSeed } from "@/lib/crm/seed";

// Pretend the CRM has Firebase configured so the catalog hooks talk to the API.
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

const MEDIA_URL = "https://cdn.dreamplanet.test/media/site/kashmir/kashmir.jpg";

const mediaRecord = {
  key: "kashmir",
  objectKey: "media/site/kashmir/kashmir.jpg",
  url: MEDIA_URL,
  published: true,
};

const apiDestination = {
  slug: "kashmir",
  name: "Kashmir",
  region: "domestic",
  country: "India",
  image: "kashmir",
  mood: "Paradise on earth",
  blurb: "Dal lake and gardens.",
  bestTime: "Mar – Oct",
  published: true,
  updatedAt: "2026-01-02T00:00:00.000Z",
};

describe("catalog hooks (API mode)", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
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

  it("loads destinations from the API and resolves images from the R2 media library", async () => {
    await prepareToken();
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/crm/media")) return jsonResponse({ success: true, data: [mediaRecord] });
      if (url.endsWith("/crm/destinations")) {
        return jsonResponse({ success: true, data: [apiDestination] });
      }
      throw new Error(`Unexpected request ${url}`);
    });
    const { useDestinationsCatalog } = await import("@/lib/crm/catalog");

    const { result } = renderHook(() => useDestinationsCatalog());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.usingApi).toBe(true);
    expect(result.current.error).toBeNull();
    expect(result.current.items).toHaveLength(1);
    expect(result.current.items[0]?.image).toBe(MEDIA_URL);
  });

  it("shows a clear error instead of demo data when the API rejects the session", async () => {
    await prepareToken();
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/crm/media")) return jsonResponse({ success: true, data: [mediaRecord] });
      if (url.endsWith("/crm/destinations")) {
        return jsonResponse(
          {
            success: false,
            error: {
              code: "UNAUTHENTICATED",
              message: "Your session has expired. Sign in again to continue.",
            },
          },
          401,
        );
      }
      throw new Error(`Unexpected request ${url}`);
    });
    const { useDestinationsCatalog } = await import("@/lib/crm/catalog");

    const { result } = renderHook(() => useDestinationsCatalog());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.usingApi).toBe(true);
    expect(result.current.items).toEqual([]);
    expect(result.current.error).toBe("Your session has expired. Sign in again to continue.");
    // Media list + the first 401 + one forced-refresh retry.
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("shows a clear error instead of demo data when the API is unreachable", async () => {
    await prepareToken();
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/crm/media")) return jsonResponse({ success: true, data: [mediaRecord] });
      if (url.endsWith("/crm/packages")) throw new TypeError("Failed to fetch");
      throw new Error(`Unexpected request ${url}`);
    });
    const { usePackagesCatalog } = await import("@/lib/crm/catalog");

    const { result } = renderHook(() => usePackagesCatalog());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.usingApi).toBe(true);
    expect(result.current.items).toEqual([]);
    expect(result.current.error).toContain("Can't reach the Dream Planet API");
  });

  const apiEnquiry = {
    id: "enq-001",
    type: "Package enquiry",
    name: "Asha Rao",
    phone: "+91 98765 43210",
    email: "asha@example.test",
    destinationId: "kashmir",
    packageId: "kashmir-honeymoon",
    status: "New",
    fields: [{ label: "Travellers", value: "2" }],
    message: "Looking for a March trip.",
    notes: [],
    followUpDate: "",
    submittedAt: "2026-01-02T09:00:00.000Z",
  };

  it("loads enquiries from the API without requesting the media library", async () => {
    await prepareToken();
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/crm/enquiries"))
        return jsonResponse({ success: true, data: [apiEnquiry] });
      throw new Error(`Unexpected request ${url}`);
    });
    const { useEnquiriesCatalog } = await import("@/lib/crm/catalog");

    const { result } = renderHook(() => useEnquiriesCatalog());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.usingApi).toBe(true);
    expect(result.current.error).toBeNull();
    expect(result.current.items).toHaveLength(1);
    expect(result.current.items[0]?.id).toBe("enq-001");
    expect(result.current.items[0]?.sample).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("sends create, update, status and delete requests for enquiries", async () => {
    await prepareToken();
    const calls: { url: string; method: string; body: unknown }[] = [];
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      calls.push({ url, method, body });
      if (url.endsWith("/crm/enquiries") && method === "GET") {
        return jsonResponse({ success: true, data: [apiEnquiry] });
      }
      if (url.endsWith("/crm/enquiries") && method === "POST") {
        return jsonResponse({ success: true, data: { ...apiEnquiry, id: "enq-002" } }, 201);
      }
      if (url.endsWith("/crm/enquiries/enq-001") && method === "PATCH") {
        return jsonResponse({ success: true, data: { ...apiEnquiry, ...(body as object) } });
      }
      if (url.endsWith("/crm/enquiries/enq-001") && method === "DELETE") {
        return jsonResponse({ success: true, data: { id: "enq-001" } });
      }
      throw new Error(`Unexpected request ${method} ${url}`);
    });
    const { useEnquiriesCatalog } = await import("@/lib/crm/catalog");

    const { result } = renderHook(() => useEnquiriesCatalog());
    await waitFor(() => expect(result.current.loading).toBe(false));
    const record = result.current.items[0]!;

    await act(async () => {
      await result.current.create({
        ...record,
        id: "",
        name: "  New Traveller  ",
        submittedAt: "",
      });
    });
    await act(async () => {
      await result.current.update({ ...record, name: "Asha R.", message: " Updated message " });
    });
    await act(async () => {
      await result.current.setStatus("enq-001", "Converted");
    });
    await act(async () => {
      await result.current.remove("enq-001");
    });

    const writes = calls.filter((call) => call.method !== "GET");
    expect(
      writes.map((call) => `${call.method} ${call.url.slice(call.url.indexOf("/crm/"))}`),
    ).toEqual([
      "POST /crm/enquiries",
      "PATCH /crm/enquiries/enq-001",
      "PATCH /crm/enquiries/enq-001",
      "DELETE /crm/enquiries/enq-001",
    ]);

    const createBody = writes[0]?.body as Record<string, unknown>;
    expect(createBody).toEqual({
      type: "Package enquiry",
      name: "New Traveller",
      phone: "+91 98765 43210",
      email: "asha@example.test",
      destinationId: "kashmir",
      customDestination: "",
      packageId: "kashmir-honeymoon",
      status: "New",
      message: "Looking for a March trip.",
      fields: [{ label: "Travellers", value: "2" }],
      notes: [],
      followUpDate: "",
    });
    expect(Object.keys(createBody)).not.toContain("id");
    expect(Object.keys(createBody)).not.toContain("submittedAt");
    expect(writes[1]?.body).toMatchObject({ name: "Asha R.", message: "Updated message" });
    // A status change sends only the status field.
    expect(writes[2]?.body).toEqual({ status: "Converted" });
    expect(writes[3]?.body).toBeUndefined();
    // Every write is followed by a refresh of the enquiry list.
    expect(calls.filter((call) => call.method === "GET")).toHaveLength(5);
  });

  it("retries an enquiry load after a server error", async () => {
    await prepareToken();
    let fail = true;
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (!url.endsWith("/crm/enquiries")) throw new Error(`Unexpected request ${url}`);
      if (fail) {
        fail = false;
        return jsonResponse(
          {
            success: false,
            error: { code: "INTERNAL_ERROR", message: "Firestore is unavailable." },
          },
          500,
        );
      }
      return jsonResponse({ success: true, data: [apiEnquiry] });
    });
    const { useEnquiriesCatalog } = await import("@/lib/crm/catalog");

    const { result } = renderHook(() => useEnquiriesCatalog());
    await waitFor(() => expect(result.current.error).toBe("Firestore is unavailable."));
    expect(result.current.items).toEqual([]);

    act(() => {
      result.current.reload();
    });

    await waitFor(() => expect(result.current.error).toBeNull());
    expect(result.current.items).toHaveLength(1);
    expect(result.current.items[0]?.id).toBe("enq-001");
  });

  const apiFormSetting = {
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
    ],
    submitLabel: "Send enquiry",
    successMessage: "Thank you.",
    popupEnabled: true,
    popupHeading: "A journey shaped around you.",
    popupDescription: "Tell us what inspires you.",
    active: true,
  };

  it("loads, updates and restores form settings through the API without the media library", async () => {
    await prepareToken();
    const calls: { url: string; method: string; body: unknown }[] = [];
    let forms = [apiFormSetting];
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      calls.push({ url, method, body });
      if (url.endsWith("/crm/form-settings") && method === "GET") {
        return jsonResponse({ success: true, data: forms });
      }
      if (url.endsWith("/crm/form-settings") && method === "POST") {
        const created = body as typeof apiFormSetting;
        forms = [...forms, created];
        return jsonResponse({ success: true, data: created }, 201);
      }
      if (url.endsWith("/crm/form-settings/general") && method === "PATCH") {
        const updated = { ...forms[0], ...(body as object) } as typeof apiFormSetting;
        forms = [updated];
        return jsonResponse({ success: true, data: updated });
      }
      throw new Error(`Unexpected request ${method} ${url}`);
    });
    const { useFormSettingsCatalog } = await import("@/lib/crm/catalog");

    const { result } = renderHook(() => useFormSettingsCatalog());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.usingApi).toBe(true);
    expect(result.current.error).toBeNull();
    expect(result.current.items[0]?.id).toBe("general");
    // Form settings carry no media, so the media library is not requested.
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const record = result.current.items[0]!;
    await act(async () => {
      await result.current.update({ ...record, heading: "Plan with us", active: false });
    });
    const patch = calls.find((call) => call.method === "PATCH");
    expect(patch?.url).toContain("/crm/form-settings/general");
    expect(patch?.body).toMatchObject({ heading: "Plan with us", active: false });
    expect(patch?.body).not.toHaveProperty("id");
    expect(result.current.items[0]?.heading).toBe("Plan with us");

    await act(async () => {
      await result.current.restoreDefaults(createSeed().forms);
    });
    const postedIds = calls
      .filter((call) => call.method === "POST")
      .map((call) => (call.body as { id: string }).id);
    // Existing configurations are never overwritten: only missing defaults are created.
    expect(postedIds).toEqual(["corporate", "honeymoon", "family", "adventure", "group", "luxury"]);
    const firstPost = calls.find((call) => call.method === "POST");
    expect(firstPost?.body).toMatchObject({ id: "corporate", active: true });
    expect(result.current.items).toHaveLength(7);

    // Running it again has nothing to create.
    await act(async () => {
      await result.current.restoreDefaults(createSeed().forms);
    });
    expect(calls.filter((call) => call.method === "POST")).toHaveLength(6);
  });

  const apiReview = {
    id: "rev-001",
    name: "Neha Kulkarni",
    rating: 5,
    title: "A week in paradise",
    text: "Dal Lake at sunrise was unforgettable.",
    destinationId: "kashmir",
    images: ["kashmir"],
    status: "pending",
    featured: false,
    createdAt: "2026-01-02T09:00:00.000Z",
    updatedAt: "2026-01-02T09:00:00.000Z",
  };

  it("loads reviews with resolved photos and sends create, update, moderation and delete requests", async () => {
    await prepareToken();
    const calls: { url: string; method: string; body: unknown }[] = [];
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      calls.push({ url, method, body });
      if (url.endsWith("/crm/media") && method === "GET") {
        return jsonResponse({ success: true, data: [mediaRecord] });
      }
      if (url.endsWith("/crm/reviews") && method === "GET") {
        return jsonResponse({ success: true, data: [apiReview] });
      }
      if (url.endsWith("/crm/reviews") && method === "POST") {
        return jsonResponse({ success: true, data: { ...apiReview, id: "rev-002" } }, 201);
      }
      if (url.endsWith("/crm/reviews/rev-001") && method === "PATCH") {
        return jsonResponse({ success: true, data: { ...apiReview, ...(body as object) } });
      }
      if (url.endsWith("/crm/reviews/rev-001") && method === "DELETE") {
        return jsonResponse({ success: true, data: { id: "rev-001" } });
      }
      throw new Error(`Unexpected request ${method} ${url}`);
    });
    const { useReviewsCatalog } = await import("@/lib/crm/catalog");

    const { result } = renderHook(() => useReviewsCatalog());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.usingApi).toBe(true);
    expect(result.current.error).toBeNull();
    const record = result.current.items[0]!;
    // Media keys are resolved through the R2 media library for the UI.
    expect(record.images).toEqual([MEDIA_URL]);
    expect(record.status).toBe("pending");

    await act(async () => {
      await result.current.create({
        ...record,
        id: "",
        name: "  New Traveller  ",
        createdAt: "",
      });
    });
    await act(async () => {
      await result.current.update({ ...record, title: " A week in paradise " });
    });
    await act(async () => {
      await result.current.setStatus("rev-001", "published");
    });
    await act(async () => {
      await result.current.setFeatured("rev-001", true);
    });
    await act(async () => {
      await result.current.remove("rev-001");
    });

    const writes = calls.filter((call) => call.method !== "GET");
    expect(
      writes.map((call) => `${call.method} ${call.url.slice(call.url.indexOf("/crm/"))}`),
    ).toEqual([
      "POST /crm/reviews",
      "PATCH /crm/reviews/rev-001",
      "PATCH /crm/reviews/rev-001",
      "PATCH /crm/reviews/rev-001",
      "DELETE /crm/reviews/rev-001",
    ]);

    // Create sends the trimmed fields plus the photo's media key.
    expect(writes[0]?.body).toEqual({
      name: "New Traveller",
      rating: 5,
      title: "A week in paradise",
      text: "Dal Lake at sunrise was unforgettable.",
      destinationId: "kashmir",
      customDestination: "",
      images: ["kashmir"],
      status: "pending",
      featured: false,
    });
    // A CRM edit never touches the review's photos or server-owned fields.
    const updateBody = writes[1]?.body as Record<string, unknown>;
    expect(updateBody).toMatchObject({ title: "A week in paradise" });
    expect(Object.keys(updateBody)).not.toContain("images");
    expect(Object.keys(updateBody)).not.toContain("id");
    expect(Object.keys(updateBody)).not.toContain("createdAt");
    // Moderation sends only the field that changed.
    expect(writes[2]?.body).toEqual({ status: "published" });
    expect(writes[3]?.body).toEqual({ featured: true });
    expect(writes[4]?.body).toBeUndefined();
    // Every write is followed by a refresh of the review list.
    expect(
      calls.filter((call) => call.method === "GET" && call.url.endsWith("/crm/reviews")),
    ).toHaveLength(6);
  });

  const apiSale = {
    id: "sale-001",
    customerName: "Ravi Deshmukh",
    phone: "+91 98765 43210",
    packageId: "kashmir-delight",
    travelDate: "2026-04-12",
    travellers: 2,
    saleAmount: 80000,
    advanceAmount: 20000,
    remainingAmount: 60000,
    saleDate: "2026-02-10",
    source: "Instagram",
    notes: "",
    paymentStatus: "Partially Paid",
    createdAt: "2026-02-10T09:00:00.000Z",
    updatedAt: "2026-02-10T09:00:00.000Z",
  };

  const apiPackage = {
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
    popularity: 10,
    summary: "Dal lake and gardens.",
    highlights: [],
    itinerary: [],
    inclusions: [],
    exclusions: [],
    info: [],
    published: true,
    updatedAt: "2026-02-10T09:00:00.000Z",
  };

  it("loads sales with package labels and sends create, update and delete requests", async () => {
    await prepareToken();
    const calls: { url: string; method: string; body: unknown }[] = [];
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      calls.push({ url, method, body });
      if (url.endsWith("/crm/media") && method === "GET") {
        return jsonResponse({ success: true, data: [mediaRecord] });
      }
      if (url.endsWith("/crm/packages") && method === "GET") {
        return jsonResponse({ success: true, data: [apiPackage] });
      }
      if (url.endsWith("/crm/destinations") && method === "GET") {
        return jsonResponse({ success: true, data: [apiDestination] });
      }
      if (url.endsWith("/crm/sales") && method === "GET") {
        return jsonResponse({ success: true, data: [apiSale] });
      }
      if (url.endsWith("/crm/sales") && method === "POST") {
        return jsonResponse({ success: true, data: { ...apiSale, id: "sale-002" } }, 201);
      }
      if (url.endsWith("/crm/sales/sale-001") && method === "PATCH") {
        return jsonResponse({ success: true, data: { ...apiSale, ...(body as object) } });
      }
      if (url.endsWith("/crm/sales/sale-001") && method === "DELETE") {
        return jsonResponse({ success: true, data: { id: "sale-001" } });
      }
      throw new Error(`Unexpected request ${method} ${url}`);
    });
    const { useSalesCatalog } = await import("@/lib/crm/catalog");

    const { result } = renderHook(() => useSalesCatalog());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.usingApi).toBe(true);
    expect(result.current.error).toBeNull();
    // The stored package slug is shown with its catalog title and destination name.
    await waitFor(() => expect(result.current.items[0]?.packageName).toBe("Kashmir Delight"));
    const record = result.current.items[0]!;
    expect(record.packageId).toBe("kashmir-delight");
    expect(record.destination).toBe("Kashmir");
    expect(record.remainingAmount).toBe(60000);
    expect(record.paymentStatus).toBe("Partially Paid");

    await act(async () => {
      await result.current.create({
        ...record,
        id: "",
        customerName: "  New Customer  ",
        saleAmount: 50000,
        advanceAmount: 50000,
        remainingAmount: 0,
        paymentStatus: "Paid",
      });
    });
    await act(async () => {
      await result.current.update({
        ...record,
        advanceAmount: 80000,
        remainingAmount: 0,
        paymentStatus: "Paid",
      });
    });
    await act(async () => {
      await result.current.remove("sale-001");
    });

    const writes = calls.filter((call) => call.method !== "GET");
    expect(
      writes.map((call) => `${call.method} ${call.url.slice(call.url.indexOf("/crm/"))}`),
    ).toEqual(["POST /crm/sales", "PATCH /crm/sales/sale-001", "DELETE /crm/sales/sale-001"]);

    // Only editable fields are sent: the balance, status and labels stay server-side.
    const createBody = writes[0]?.body as Record<string, unknown>;
    expect(createBody).toEqual({
      customerName: "New Customer",
      phone: "+91 98765 43210",
      packageId: "kashmir-delight",
      travelDate: "2026-04-12",
      travellers: 2,
      saleAmount: 50000,
      advanceAmount: 50000,
      saleDate: "2026-02-10",
      source: "Instagram",
      notes: "",
    });
    expect(Object.keys(createBody)).not.toContain("id");
    expect(Object.keys(createBody)).not.toContain("remainingAmount");
    expect(Object.keys(createBody)).not.toContain("paymentStatus");
    expect(Object.keys(createBody)).not.toContain("packageName");
    expect(Object.keys(createBody)).not.toContain("destination");
    // An edit sends the same fields, even when the record already claims to be fully paid.
    const updateBody = writes[1]?.body as Record<string, unknown>;
    expect(updateBody).toMatchObject({ saleAmount: 80000, advanceAmount: 80000 });
    expect(Object.keys(updateBody)).not.toContain("remainingAmount");
    expect(Object.keys(updateBody)).not.toContain("paymentStatus");
    expect(writes[2]?.body).toBeUndefined();
    // Every write is followed by a refresh of the sales list.
    expect(
      calls.filter((call) => call.method === "GET" && call.url.endsWith("/crm/sales")),
    ).toHaveLength(4);
  });

  it("retries a sales load after a server error", async () => {
    await prepareToken();
    let fail = true;
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/crm/media")) return jsonResponse({ success: true, data: [] });
      if (url.endsWith("/crm/packages")) return jsonResponse({ success: true, data: [] });
      if (url.endsWith("/crm/destinations")) return jsonResponse({ success: true, data: [] });
      if (!url.endsWith("/crm/sales")) throw new Error(`Unexpected request ${url}`);
      if (fail) {
        fail = false;
        return jsonResponse(
          {
            success: false,
            error: { code: "INTERNAL_ERROR", message: "Firestore is unavailable." },
          },
          500,
        );
      }
      return jsonResponse({ success: true, data: [apiSale] });
    });
    const { useSalesCatalog } = await import("@/lib/crm/catalog");

    const { result } = renderHook(() => useSalesCatalog());
    await waitFor(() => expect(result.current.error).toBe("Firestore is unavailable."));
    expect(result.current.items).toEqual([]);

    act(() => {
      result.current.reload();
    });

    await waitFor(() => expect(result.current.error).toBeNull());
    expect(result.current.items).toHaveLength(1);
    expect(result.current.items[0]?.id).toBe("sale-001");
    // Without the package catalogs the slug is shown as-is rather than hiding the sale.
    expect(result.current.items[0]?.packageName).toBe("kashmir-delight");
    expect(result.current.items[0]?.destination).toBe("");
  });

  const apiPayment = {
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

  it("derives payment rows from sales and receipts, then sends create, update and delete", async () => {
    await prepareToken();
    const calls: { url: string; method: string; body: unknown }[] = [];
    let payments = [apiPayment];
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      calls.push({ url, method, body });
      if (url.endsWith("/crm/media") && method === "GET") {
        return jsonResponse({ success: true, data: [mediaRecord] });
      }
      if (url.endsWith("/crm/packages") && method === "GET") {
        return jsonResponse({ success: true, data: [apiPackage] });
      }
      if (url.endsWith("/crm/destinations") && method === "GET") {
        return jsonResponse({ success: true, data: [apiDestination] });
      }
      if (url.endsWith("/crm/sales") && method === "GET") {
        return jsonResponse({ success: true, data: [apiSale] });
      }
      if (url.endsWith("/crm/payments") && method === "GET") {
        return jsonResponse({ success: true, data: payments });
      }
      if (url.endsWith("/crm/payments") && method === "POST") {
        const created = { ...apiPayment, ...(body as object), id: "payment-002" };
        payments = [created];
        return jsonResponse({ success: true, data: created }, 201);
      }
      if (url.endsWith("/crm/payments/payment-001") && method === "PATCH") {
        const updated = { ...apiPayment, ...(body as object) };
        payments = [updated];
        return jsonResponse({ success: true, data: updated });
      }
      if (url.endsWith("/crm/payments/payment-001") && method === "DELETE") {
        payments = [];
        return jsonResponse({ success: true, data: { id: "payment-001" } });
      }
      throw new Error(`Unexpected request ${method} ${url}`);
    });
    const { usePaymentsCatalog } = await import("@/lib/crm/catalog");

    const { result } = renderHook(() => usePaymentsCatalog());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.usingApi).toBe(true);
    expect(result.current.error).toBeNull();
    // The row is derived from the sale plus its receipts; a receipt stores no labels.
    await waitFor(() => expect(result.current.items[0]?.packageName).toBe("Kashmir Delight"));
    const row = result.current.items[0]!;
    expect(row.id).toBe("sale-001");
    expect(row.customerName).toBe("Ravi Deshmukh");
    expect(row.totalAmount).toBe(80000);
    expect(row.amountPaid).toBe(50000);
    expect(row.remainingAmount).toBe(30000);
    expect(row.status).toBe("Partially Paid");
    expect(row.paymentDate).toBe("2026-03-05");
    expect(row.method).toBe("UPI");
    expect(row.reference).toBe("UTR-8842");
    expect(row.history).toHaveLength(1);
    expect(row.history[0]).toMatchObject({
      id: "payment-001",
      amount: 30000,
      date: "2026-03-05",
      method: "UPI",
    });

    await act(async () => {
      await result.current.create({
        saleId: "sale-001",
        amount: 10000,
        method: "Cash",
        paymentDate: "2026-03-08",
        reference: "  RCPT-1 ",
        notes: " Balance ",
      });
    });
    await act(async () => {
      await result.current.update("payment-001", {
        saleId: "sale-001",
        amount: 25000,
        method: "UPI",
        paymentDate: "2026-03-05",
        reference: "",
        notes: "",
      });
    });
    await act(async () => {
      await result.current.remove("payment-001");
    });

    const writes = calls.filter((call) => call.method !== "GET");
    expect(
      writes.map((call) => `${call.method} ${call.url.slice(call.url.indexOf("/crm/"))}`),
    ).toEqual([
      "POST /crm/payments",
      "PATCH /crm/payments/payment-001",
      "DELETE /crm/payments/payment-001",
    ]);

    // Only receipt fields travel to the API: balances, status and history stay derived.
    const createBody = writes[0]?.body as Record<string, unknown>;
    expect(createBody).toEqual({
      saleId: "sale-001",
      amount: 10000,
      method: "Cash",
      paymentDate: "2026-03-08",
      reference: "RCPT-1",
      notes: "Balance",
    });
    for (const key of [
      "id",
      "createdAt",
      "updatedAt",
      "customerName",
      "phone",
      "packageName",
      "totalAmount",
      "amountPaid",
      "remainingAmount",
      "status",
      "history",
    ]) {
      expect(Object.keys(createBody)).not.toContain(key);
    }
    const updateBody = writes[1]?.body as Record<string, unknown>;
    expect(updateBody).toMatchObject({ saleId: "sale-001", amount: 25000, method: "UPI" });
    expect(Object.keys(updateBody)).not.toContain("remainingAmount");
    expect(Object.keys(updateBody)).not.toContain("status");
    expect(Object.keys(updateBody)).not.toContain("history");
    expect(writes[2]?.body).toBeUndefined();
    // Every write refreshes both the payments list and the sales list.
    expect(
      calls.filter((call) => call.method === "GET" && call.url.endsWith("/crm/payments")),
    ).toHaveLength(4);
    expect(
      calls.filter((call) => call.method === "GET" && call.url.endsWith("/crm/sales")),
    ).toHaveLength(4);
  });

  const apiConfirmedClient = {
    id: "client-001",
    fullName: "Asha Rao",
    phone: "+91 98765 43210",
    email: "asha@example.test",
    address: "12 Lake View Road",
    travellers: 2,
    emergencyContact: "+91 90000 00000",
    packageId: "kashmir-delight",
    departureCity: "Mumbai",
    startDate: "2026-04-12",
    endDate: "2026-04-16",
    days: 5,
    nights: 4,
    hotel: "Houseboat",
    transport: "Tempo traveller",
    pickup: "Srinagar airport",
    inclusions: "Houseboat stay, Daily breakfast",
    exclusions: "Flights",
    specialInstructions: "Late arrival",
    notes: "Anniversary trip",
    totalAmount: 80000,
    advanceReceived: 20000,
    remainingAmount: 60000,
    paymentStatus: "Partially Paid",
    documents: [],
    createdAt: "2026-02-10T09:00:00.000Z",
    updatedAt: "2026-02-10T09:00:00.000Z",
  };

  it("loads confirmed clients with package labels and sends create, update and delete requests", async () => {
    await prepareToken();
    const calls: { url: string; method: string; body: unknown }[] = [];
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      calls.push({ url, method, body });
      if (url.endsWith("/crm/media") && method === "GET") {
        return jsonResponse({ success: true, data: [] });
      }
      if (url.endsWith("/crm/packages") && method === "GET") {
        return jsonResponse({ success: true, data: [apiPackage] });
      }
      if (url.endsWith("/crm/destinations") && method === "GET") {
        return jsonResponse({ success: true, data: [apiDestination] });
      }
      if (url.endsWith("/crm/confirmed-clients") && method === "GET") {
        return jsonResponse({ success: true, data: [apiConfirmedClient] });
      }
      if (url.endsWith("/crm/confirmed-clients") && method === "POST") {
        return jsonResponse(
          { success: true, data: { ...apiConfirmedClient, id: "client-002" } },
          201,
        );
      }
      if (url.endsWith("/crm/confirmed-clients/client-001") && method === "PATCH") {
        return jsonResponse({
          success: true,
          data: { ...apiConfirmedClient, ...(body as object) },
        });
      }
      if (url.endsWith("/crm/confirmed-clients/client-001") && method === "DELETE") {
        return jsonResponse({ success: true, data: { id: "client-001" } });
      }
      throw new Error(`Unexpected request ${method} ${url}`);
    });
    const { useConfirmedClientsCatalog } = await import("@/lib/crm/catalog");

    const { result } = renderHook(() => useConfirmedClientsCatalog());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.usingApi).toBe(true);
    expect(result.current.error).toBeNull();
    // The stored package slug is shown with its catalog title and destination name.
    await waitFor(() => expect(result.current.items[0]?.packageName).toBe("Kashmir Delight"));
    const record = result.current.items[0]!;
    expect(record.packageId).toBe("kashmir-delight");
    expect(record.destination).toBe("Kashmir");
    expect(record.remainingAmount).toBe(60000);
    expect(record.paymentStatus).toBe("Partially Paid");

    await act(async () => {
      await result.current.create({
        ...record,
        id: "",
        fullName: "  New Traveller  ",
        totalAmount: 50000,
        advanceReceived: 50000,
        remainingAmount: 0,
        paymentStatus: "Paid",
      });
    });
    await act(async () => {
      await result.current.update({
        ...record,
        advanceReceived: 80000,
        remainingAmount: 0,
        paymentStatus: "Paid",
      });
    });
    await act(async () => {
      await result.current.remove("client-001");
    });
    const writes = calls.filter((call) => call.method !== "GET");
    expect(
      writes.map((call) => `${call.method} ${call.url.slice(call.url.indexOf("/crm/"))}`),
    ).toEqual([
      "POST /crm/confirmed-clients",
      "PATCH /crm/confirmed-clients/client-001",
      "DELETE /crm/confirmed-clients/client-001",
    ]);

    // Only editable fields are sent: the balance, status and labels stay server-side.
    const createBody = writes[0]?.body as Record<string, unknown>;
    expect(createBody).toEqual({
      fullName: "New Traveller",
      phone: "+91 98765 43210",
      email: "asha@example.test",
      address: "12 Lake View Road",
      travellers: 2,
      emergencyContact: "+91 90000 00000",
      packageId: "kashmir-delight",
      departureCity: "Mumbai",
      startDate: "2026-04-12",
      endDate: "2026-04-16",
      days: 5,
      nights: 4,
      hotel: "Houseboat",
      transport: "Tempo traveller",
      pickup: "Srinagar airport",
      inclusions: "Houseboat stay, Daily breakfast",
      exclusions: "Flights",
      specialInstructions: "Late arrival",
      notes: "Anniversary trip",
      totalAmount: 50000,
      advanceReceived: 50000,
      documents: [],
    });
    for (const key of [
      "id",
      "createdAt",
      "updatedAt",
      "remainingAmount",
      "paymentStatus",
      "packageName",
      "destination",
    ]) {
      expect(Object.keys(createBody)).not.toContain(key);
    }
    // An edit resends the whole editable record, even when it claims to be fully paid.
    const updateBody = writes[1]?.body as Record<string, unknown>;
    expect(updateBody).toMatchObject({ totalAmount: 80000, advanceReceived: 80000 });
    expect(Object.keys(updateBody)).not.toContain("remainingAmount");
    expect(Object.keys(updateBody)).not.toContain("paymentStatus");
    expect(writes[2]?.body).toBeUndefined();
    // Every write is followed by a refresh of the confirmed clients list.
    expect(
      calls.filter((call) => call.method === "GET" && call.url.endsWith("/crm/confirmed-clients")),
    ).toHaveLength(4);
  });
});

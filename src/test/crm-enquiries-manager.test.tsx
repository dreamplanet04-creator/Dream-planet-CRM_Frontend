import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Pretend the CRM has Firebase configured so the Enquiries manager talks to the API.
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

const apiEnquiry = {
  id: "enq-001",
  type: "Package enquiry",
  name: "Asha Rao",
  phone: "+91 98765 43210",
  email: "asha@example.test",
  destinationId: "",
  packageId: "",
  status: "New",
  fields: [],
  message: "Looking for a March trip.",
  notes: [],
  followUpDate: "",
  submittedAt: "2026-01-02T09:00:00.000Z",
};

// The enquiry carries the package slug the conversion copies onto the confirmed client.
const linkedEnquiry = { ...apiEnquiry, destinationId: "kashmir", packageId: "kashmir-delight" };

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
  inclusions: ["Houseboat stay", "Daily breakfast"],
  exclusions: ["Flights"],
  info: [],
  published: true,
  updatedAt: "2026-02-10T09:00:00.000Z",
};

const apiDestination = {
  slug: "kashmir",
  name: "Kashmir",
  region: "domestic",
  country: "India",
  image: "",
  mood: "Paradise on earth",
  blurb: "Dal lake and gardens.",
  bestTime: "Mar – Oct",
  published: true,
  updatedAt: "2026-02-10T00:00:00.000Z",
};

const apiConfirmedClient = {
  id: "client-001",
  fullName: "Asha Rao",
  phone: "+91 98765 43210",
  email: "asha@example.test",
  address: "",
  travellers: 1,
  emergencyContact: "",
  packageId: "kashmir-delight",
  departureCity: "",
  startDate: "",
  endDate: "",
  days: 5,
  nights: 4,
  hotel: "",
  transport: "",
  pickup: "",
  inclusions: "Houseboat stay, Daily breakfast",
  exclusions: "Flights",
  specialInstructions: "",
  notes: "Looking for a March trip.",
  totalAmount: 80000,
  advanceReceived: 0,
  remainingAmount: 80000,
  paymentStatus: "Pending",
  documents: [],
  createdAt: "2026-02-10T09:00:00.000Z",
  updatedAt: "2026-02-10T09:00:00.000Z",
};

describe("EnquiriesManager (API mode)", () => {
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

  type Write = { url: string; method: string; body: unknown };

  /**
   * Serves the catalogs the Enquiries manager reads and records every write. The
   * enquiry list is released a tick late so the package and confirmed-client
   * catalogs conversion reads are already loaded when the row appears.
   */
  function mockApi(
    options: { enquiries?: unknown[]; clients?: unknown[]; rejectClient?: boolean } = {},
  ): Write[] {
    const writes: Write[] = [];
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method ?? "GET").toUpperCase();
      const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      if (method !== "GET") writes.push({ url, method, body });
      if (url.endsWith("/crm/media")) return jsonResponse({ success: true, data: [] });
      if (url.endsWith("/crm/packages")) return jsonResponse({ success: true, data: [apiPackage] });
      if (url.endsWith("/crm/destinations")) {
        return jsonResponse({ success: true, data: [apiDestination] });
      }
      if (url.endsWith("/crm/confirmed-clients") && method === "GET") {
        return jsonResponse({ success: true, data: options.clients ?? [] });
      }
      if (url.endsWith("/crm/confirmed-clients") && method === "POST") {
        if (options.rejectClient) {
          return jsonResponse(
            {
              success: false,
              error: {
                code: "VALIDATION_ERROR",
                message: "Confirmed client validation failed.",
                details: [{ path: "fullName", message: "Enter the client's full name." }],
              },
            },
            400,
          );
        }
        return jsonResponse(
          { success: true, data: { ...apiConfirmedClient, ...(body as object) } },
          201,
        );
      }
      if (url.endsWith("/crm/enquiries") && method === "GET") {
        await new Promise((resolve) => setTimeout(resolve, 0));
        return jsonResponse({ success: true, data: options.enquiries ?? [apiEnquiry] });
      }
      if (url.endsWith("/crm/enquiries/enq-001") && method === "PATCH") {
        return jsonResponse({ success: true, data: { ...apiEnquiry, ...(body as object) } });
      }
      throw new Error(`Unexpected request ${method} ${url}`);
    });
    return writes;
  }

  it("shows the load failure, retries, and then renders the enquiry row", async () => {
    await prepareToken();
    let failEnquiries = true;
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/crm/media")) return jsonResponse({ success: true, data: [] });
      if (url.endsWith("/crm/destinations") || url.endsWith("/crm/packages")) {
        return jsonResponse({ success: true, data: [] });
      }
      if (url.endsWith("/crm/enquiries")) {
        if (failEnquiries) {
          failEnquiries = false;
          return jsonResponse(
            {
              success: false,
              error: { code: "INTERNAL_ERROR", message: "Firestore is unavailable." },
            },
            500,
          );
        }
        return jsonResponse({ success: true, data: [apiEnquiry] });
      }
      throw new Error(`Unexpected request ${url}`);
    });
    const { EnquiriesManager } = await import("@/components/crm/crud-modules");

    render(<EnquiriesManager />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Enquiries couldn't be loaded");
    expect(alert).toHaveTextContent("Firestore is unavailable.");

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));

    expect(await screen.findByText("Asha Rao")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("2026-01-02")).toBeInTheDocument();
  });

  it("keeps the add dialog open and shows the validation message when the API rejects a new enquiry", async () => {
    await prepareToken();
    const writes: { method: string; body: unknown }[] = [];
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (method !== "GET") {
        writes.push({
          method,
          body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
        });
      }
      if (url.endsWith("/crm/media")) return jsonResponse({ success: true, data: [] });
      if (url.endsWith("/crm/destinations") || url.endsWith("/crm/packages")) {
        return jsonResponse({ success: true, data: [] });
      }
      if (url.endsWith("/crm/enquiries") && method === "GET") {
        return jsonResponse({ success: true, data: [apiEnquiry] });
      }
      if (url.endsWith("/crm/enquiries") && method === "POST") {
        return jsonResponse(
          {
            success: false,
            error: {
              code: "VALIDATION_ERROR",
              message: "Enquiry validation failed.",
              details: [{ path: "email", message: "Enter a valid email address." }],
            },
          },
          400,
        );
      }
      throw new Error(`Unexpected request ${method} ${url}`);
    });
    const { EnquiriesManager } = await import("@/components/crm/crud-modules");

    render(<EnquiriesManager />);
    expect(await screen.findByText("Asha Rao")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /add enquiry/i }));
    const dialog = await screen.findByRole("dialog");
    const textboxes = within(dialog).getAllByRole("textbox");
    fireEvent.change(textboxes[0]!, { target: { value: "New Traveller" } });
    fireEvent.change(textboxes[1]!, { target: { value: "+91 90000 00000" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /add enquiry/i }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Enter a valid email address.",
    );
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({
      method: "POST",
      body: { name: "New Traveller", phone: "+91 90000 00000", status: "New" },
    });
    // The dialog stays open so the admin can fix the field and resubmit.
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("refuses to convert an enquiry whose phone is already a confirmed client", async () => {
    await prepareToken();
    const writes = mockApi({ enquiries: [linkedEnquiry], clients: [apiConfirmedClient] });
    const { toast } = await import("sonner");
    const info = vi.spyOn(toast, "info");
    const { EnquiriesManager } = await import("@/components/crm/crud-modules");

    render(<EnquiriesManager />);
    expect(await screen.findByText("Asha Rao")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Convert" }));

    expect(info).toHaveBeenCalledWith("Already confirmed", {
      description: "Asha Rao is already a confirmed client.",
    });
    expect(writes).toEqual([]);
  });

  it("asks for a package before converting an enquiry that has none", async () => {
    await prepareToken();
    const writes = mockApi();
    const { toast } = await import("sonner");
    const error = vi.spyOn(toast, "error");
    const { EnquiriesManager } = await import("@/components/crm/crud-modules");

    render(<EnquiriesManager />);
    expect(await screen.findByText("Asha Rao")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Convert" }));

    expect(error).toHaveBeenCalledWith("Asha Rao isn't linked to a package", {
      description: "Edit the enquiry, choose a package, then convert it to a confirmed client.",
    });
    expect(writes).toEqual([]);
  });

  it("creates the confirmed client before marking the enquiry converted", async () => {
    await prepareToken();
    const writes = mockApi({ enquiries: [linkedEnquiry] });
    const { toast } = await import("sonner");
    const success = vi.spyOn(toast, "success");
    const { EnquiriesManager } = await import("@/components/crm/crud-modules");

    render(<EnquiriesManager />);
    expect(await screen.findByText("Asha Rao")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Convert" }));

    await waitFor(() =>
      expect(success).toHaveBeenCalledWith("Asha Rao converted", {
        description: "The confirmed client is ready for payments and documents.",
      }),
    );
    expect(
      writes.map((call) => `${call.method} ${call.url.slice(call.url.indexOf("/crm/"))}`),
    ).toEqual(["POST /crm/confirmed-clients", "PATCH /crm/enquiries/enq-001"]);
    // The booking copies the package price, itinerary length and the enquiry message.
    expect(writes[0]?.body).toEqual({
      fullName: "Asha Rao",
      phone: "+91 98765 43210",
      email: "asha@example.test",
      address: "",
      travellers: 1,
      emergencyContact: "",
      packageId: "kashmir-delight",
      departureCity: "",
      startDate: "",
      endDate: "",
      days: 5,
      nights: 4,
      hotel: "",
      transport: "",
      pickup: "",
      inclusions: "Houseboat stay, Daily breakfast",
      exclusions: "Flights",
      specialInstructions: "",
      notes: "Looking for a March trip.",
      totalAmount: 80000,
      advanceReceived: 0,
      documents: [],
    });
    expect(writes[1]?.body).toEqual({ status: "Converted" });
  });

  it("leaves the enquiry unconverted when the API rejects the confirmed client", async () => {
    await prepareToken();
    const writes = mockApi({ enquiries: [linkedEnquiry], rejectClient: true });
    const { toast } = await import("sonner");
    const error = vi.spyOn(toast, "error");
    const { EnquiriesManager } = await import("@/components/crm/crud-modules");

    render(<EnquiriesManager />);
    expect(await screen.findByText("Asha Rao")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Convert" }));

    await waitFor(() =>
      expect(error).toHaveBeenCalledWith("Couldn't convert Asha Rao", {
        description: "Confirmed client validation failed.",
      }),
    );
    // Only the rejected POST went out, so the enquiry keeps its open status.
    expect(writes.map((call) => call.method)).toEqual(["POST"]);
  });
});

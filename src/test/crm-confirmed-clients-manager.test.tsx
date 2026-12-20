import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Pretend the CRM has Firebase configured so the Confirmed Clients page talks to the API.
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
  inclusions: ["Houseboat stay"],
  exclusions: [],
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

describe("ConfirmedClientsPage (API mode)", () => {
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

  it("shows the load failure, retries, and then renders the labelled client row", async () => {
    await prepareToken();
    let failClients = true;
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/crm/media")) return jsonResponse({ success: true, data: [] });
      if (url.endsWith("/crm/packages")) return jsonResponse({ success: true, data: [apiPackage] });
      if (url.endsWith("/crm/destinations")) {
        return jsonResponse({ success: true, data: [apiDestination] });
      }
      if (url.endsWith("/crm/confirmed-clients")) {
        if (failClients) {
          failClients = false;
          return jsonResponse(
            {
              success: false,
              error: { code: "INTERNAL_ERROR", message: "Firestore is unavailable." },
            },
            500,
          );
        }
        return jsonResponse({ success: true, data: [apiConfirmedClient] });
      }
      throw new Error(`Unexpected request ${url}`);
    });
    const { ConfirmedClientsPage } = await import("@/components/crm/module-pages");

    render(<ConfirmedClientsPage />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Confirmed clients couldn't be loaded");
    expect(alert).toHaveTextContent("Firestore is unavailable.");

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));

    expect((await screen.findAllByText("Asha Rao")).length).toBeGreaterThan(0);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    // Rows show the catalog title and destination, never the stored package slug.
    expect(screen.getAllByText("Kashmir Delight").length).toBeGreaterThan(0);
    expect(screen.getByText("Kashmir", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("Partially Paid")).toBeInTheDocument();
    expect(screen.getAllByText("₹60,000").length).toBeGreaterThan(0);
  });

  it("keeps the edit form open on a server validation error and saves on retry", async () => {
    await prepareToken();
    let clients = [apiConfirmedClient];
    let attempts = 0;
    const calls: { url: string; method: string; body: unknown }[] = [];
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method ?? "GET").toUpperCase();
      const body = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : undefined;
      calls.push({ url, method, body });
      if (url.endsWith("/crm/media")) return jsonResponse({ success: true, data: [] });
      if (url.endsWith("/crm/packages")) return jsonResponse({ success: true, data: [apiPackage] });
      if (url.endsWith("/crm/destinations")) {
        return jsonResponse({ success: true, data: [apiDestination] });
      }
      if (url.endsWith("/crm/confirmed-clients") && method === "GET") {
        return jsonResponse({ success: true, data: clients });
      }
      if (url.endsWith("/crm/confirmed-clients/client-001") && method === "PATCH") {
        attempts += 1;
        if (attempts === 1) {
          return jsonResponse(
            {
              success: false,
              error: {
                code: "VALIDATION_ERROR",
                message: "The submitted details are invalid.",
                details: [
                  {
                    path: "advanceReceived",
                    message: "Advance received cannot exceed the total tour amount.",
                  },
                ],
              },
            },
            400,
          );
        }
        clients = [
          {
            ...apiConfirmedClient,
            totalAmount: 100000,
            advanceReceived: 30000,
            remainingAmount: 70000,
          },
        ];
        return jsonResponse({ success: true, data: clients[0] });
      }
      throw new Error(`Unexpected request ${method} ${url}`);
    });
    const { ConfirmedClientsPage } = await import("@/components/crm/module-pages");

    render(<ConfirmedClientsPage />);
    expect(await screen.findByText("Partially Paid")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^edit$/i }));
    const dialog = await screen.findByRole("dialog");

    // The destination comes from the selected package, so it is read-only here.
    expect(within(dialog).getByDisplayValue("Kashmir")).toHaveAttribute("readonly");
    const numbers = within(dialog).getAllByRole("spinbutton");
    expect(numbers).toHaveLength(5);
    fireEvent.change(numbers[3]!, { target: { value: "100000" } });
    fireEvent.change(numbers[4]!, { target: { value: "30000" } });
    expect(within(dialog).getByText("₹70,000")).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: /save client/i }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Advance received cannot exceed the total tour amount.",
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    const writes = calls.filter((call) => call.method !== "GET");
    expect(writes).toHaveLength(1);
    expect(writes[0]?.method).toBe("PATCH");
    expect(writes[0]?.url).toMatch(/\/crm\/confirmed-clients\/client-001$/);
    const body = writes[0]?.body as Record<string, unknown>;
    expect(body).toMatchObject({
      fullName: "Asha Rao",
      phone: "+91 98765 43210",
      email: "asha@example.test",
      travellers: 2,
      packageId: "kashmir-delight",
      departureCity: "Mumbai",
      startDate: "2026-04-12",
      endDate: "2026-04-16",
      days: 5,
      nights: 4,
      totalAmount: 100000,
      advanceReceived: 30000,
    });
    // The API owns the derived balance and the catalogs own the labels.
    expect(Object.keys(body)).not.toContain("remainingAmount");
    expect(Object.keys(body)).not.toContain("paymentStatus");
    expect(Object.keys(body)).not.toContain("packageName");
    expect(Object.keys(body)).not.toContain("destination");
    expect(Object.keys(body)).not.toContain("id");

    fireEvent.click(within(dialog).getByRole("button", { name: /save client/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    // The list is re-read after the save and shows the server-derived balance.
    expect(await screen.findByText("₹70,000", { selector: "td" })).toBeInTheDocument();
  });

  it("deletes a confirmed client through the API and shows the empty state", async () => {
    await prepareToken();
    let clients = [apiConfirmedClient];
    const calls: { url: string; method: string }[] = [];
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method ?? "GET").toUpperCase();
      calls.push({ url, method });
      if (url.endsWith("/crm/media")) return jsonResponse({ success: true, data: [] });
      if (url.endsWith("/crm/packages")) return jsonResponse({ success: true, data: [apiPackage] });
      if (url.endsWith("/crm/destinations")) {
        return jsonResponse({ success: true, data: [apiDestination] });
      }
      if (url.endsWith("/crm/confirmed-clients") && method === "GET") {
        return jsonResponse({ success: true, data: clients });
      }
      if (url.endsWith("/crm/confirmed-clients/client-001") && method === "DELETE") {
        clients = [];
        return jsonResponse({ success: true, data: apiConfirmedClient });
      }
      throw new Error(`Unexpected request ${method} ${url}`);
    });
    const { ConfirmedClientsPage } = await import("@/components/crm/module-pages");

    render(<ConfirmedClientsPage />);
    expect(await screen.findByText("Partially Paid")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^delete$/i }));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("Delete Asha Rao?");
    expect(confirm).toHaveTextContent("Dream Planet API");
    fireEvent.click(within(confirm).getByRole("button", { name: /delete client/i }));

    expect(await screen.findByText("No confirmed clients yet")).toBeInTheDocument();
    const deletes = calls.filter((call) => call.method === "DELETE");
    expect(deletes).toHaveLength(1);
    expect(deletes[0]?.url).toMatch(/\/crm\/confirmed-clients\/client-001$/);
    expect(
      calls.filter((call) => call.method === "GET" && call.url.endsWith("/crm/confirmed-clients")),
    ).toHaveLength(2);
  });

  it("opens the A4 print preview with the labelled booking and closes it with Escape", async () => {
    await prepareToken();
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/crm/media")) return jsonResponse({ success: true, data: [] });
      if (url.endsWith("/crm/packages")) return jsonResponse({ success: true, data: [apiPackage] });
      if (url.endsWith("/crm/destinations")) {
        return jsonResponse({ success: true, data: [apiDestination] });
      }
      if (url.endsWith("/crm/confirmed-clients")) {
        return jsonResponse({ success: true, data: [apiConfirmedClient] });
      }
      throw new Error(`Unexpected request ${url}`);
    });
    const { ConfirmedClientsPage } = await import("@/components/crm/module-pages");

    render(<ConfirmedClientsPage />);
    expect(await screen.findByText("Partially Paid")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /print details/i }));
    const preview = await screen.findByRole("dialog", { name: "Tour confirmation for Asha Rao" });

    expect(within(preview).getByText("Print preview · A4 tour confirmation")).toBeInTheDocument();
    expect(within(preview).getByText("Tour Confirmation")).toBeInTheDocument();
    // The sheet is built from the labelled record, never the stored package slug.
    expect(within(preview).getByText("Kashmir Delight · 5 Days / 4 Nights")).toBeInTheDocument();
    expect(within(preview).getByText("Kashmir")).toBeInTheDocument();
    expect(within(preview).getByText("client-001")).toBeInTheDocument();
    expect(within(preview).getAllByText("12 Apr 2026 – 16 Apr 2026").length).toBeGreaterThan(0);
    expect(within(preview).getByText("INR 80,000")).toBeInTheDocument();
    expect(within(preview).getByText("INR 60,000")).toBeInTheDocument();
    expect(within(preview).getByText("Partially Paid")).toBeInTheDocument();
    expect(within(preview).getByText("Houseboat stay, Daily breakfast")).toBeInTheDocument();
    expect(within(preview).getByText("Late arrival")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("downloads the tour confirmation PDF using the customer and start date", async () => {
    await prepareToken();
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/crm/media")) return jsonResponse({ success: true, data: [] });
      if (url.endsWith("/crm/packages")) return jsonResponse({ success: true, data: [apiPackage] });
      if (url.endsWith("/crm/destinations")) {
        return jsonResponse({ success: true, data: [apiDestination] });
      }
      if (url.endsWith("/crm/confirmed-clients")) {
        return jsonResponse({ success: true, data: [apiConfirmedClient] });
      }
      throw new Error(`Unexpected request ${url}`);
    });
    // jsPDF copies its plugin surface, `save` included, from `jsPDF.API` onto every
    // instance in the constructor, so stubbing it here keeps the test from writing a
    // real PDF into the workspace. The toast the page shows once the download returns
    // its file name is what proves the whole chain ran.
    const { jsPDF } = await import("jspdf");
    const pdfApi = jsPDF.API as unknown as { save: ((fileName: string) => void) | undefined };
    const save = vi.fn();
    const originalSave = pdfApi.save;
    pdfApi.save = save;
    const { toast } = await import("sonner");
    const success = vi.spyOn(toast, "success");
    const { ConfirmedClientsPage } = await import("@/components/crm/module-pages");

    try {
      render(<ConfirmedClientsPage />);
      expect(await screen.findByText("Partially Paid")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: /download pdf/i }));
      await waitFor(() =>
        expect(success).toHaveBeenCalledWith("Tour confirmation downloaded", {
          description: "dream-planet-confirmation-asha-rao-2026-04-12.pdf",
        }),
      );
      expect(save).toHaveBeenCalledWith("dream-planet-confirmation-asha-rao-2026-04-12.pdf");
      expect(success).toHaveBeenCalledTimes(1);
    } finally {
      pdfApi.save = originalSave;
      success.mockRestore();
    }
  });
});

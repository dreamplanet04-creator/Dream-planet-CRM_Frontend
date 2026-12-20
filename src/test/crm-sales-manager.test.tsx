import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Pretend the CRM has Firebase configured so the Sales page talks to the API.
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

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

describe("SalesPage (API mode)", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.resetModules();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    // Recharts measures its container; jsdom has no ResizeObserver.
    vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function prepareToken(): Promise<void> {
    const { setTokenProvider } = await import("@/lib/crm/api-client");
    setTokenProvider(async () => "id-token");
  }

  it("shows the load failure, retries, and then renders the labelled sale row", async () => {
    await prepareToken();
    let failSales = true;
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/crm/media")) return jsonResponse({ success: true, data: [] });
      if (url.endsWith("/crm/packages")) return jsonResponse({ success: true, data: [apiPackage] });
      if (url.endsWith("/crm/destinations")) {
        return jsonResponse({ success: true, data: [apiDestination] });
      }
      if (url.endsWith("/crm/sales")) {
        if (failSales) {
          failSales = false;
          return jsonResponse(
            {
              success: false,
              error: { code: "INTERNAL_ERROR", message: "Firestore is unavailable." },
            },
            500,
          );
        }
        return jsonResponse({ success: true, data: [apiSale] });
      }
      throw new Error(`Unexpected request ${url}`);
    });
    const { SalesPage } = await import("@/components/crm/module-pages");

    render(<SalesPage />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Sales couldn't be loaded");
    expect(alert).toHaveTextContent("Firestore is unavailable.");

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));

    expect(await screen.findByText("Ravi Deshmukh")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    // Rows show the catalog title and destination, never the stored package slug.
    expect(screen.getByText("Kashmir Delight")).toBeInTheDocument();
    expect(screen.getByText("Kashmir", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("Partially Paid")).toBeInTheDocument();
  });

  it("edits a sale through the API and keeps the dialog open when the server rejects the amounts", async () => {
    await prepareToken();
    const calls: { url: string; method: string; body: unknown }[] = [];
    let sales = [apiSale];
    let patchAttempts = 0;
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      calls.push({ url, method, body });
      if (url.endsWith("/crm/media")) return jsonResponse({ success: true, data: [] });
      if (url.endsWith("/crm/packages")) return jsonResponse({ success: true, data: [apiPackage] });
      if (url.endsWith("/crm/destinations")) {
        return jsonResponse({ success: true, data: [apiDestination] });
      }
      if (url.endsWith("/crm/sales") && method === "GET") {
        return jsonResponse({ success: true, data: sales });
      }
      if (url.endsWith("/crm/sales/sale-001") && method === "PATCH") {
        patchAttempts += 1;
        if (patchAttempts === 1) {
          return jsonResponse(
            {
              success: false,
              error: {
                code: "VALIDATION_ERROR",
                message: "Sale validation failed.",
                details: [
                  {
                    path: "advanceAmount",
                    message: "Advance amount cannot exceed the sale amount.",
                  },
                ],
              },
            },
            400,
          );
        }
        sales = [{ ...apiSale, saleAmount: 90000, advanceAmount: 30000, remainingAmount: 60000 }];
        return jsonResponse({ success: true, data: sales[0] });
      }
      throw new Error(`Unexpected request ${method} ${url}`);
    });
    const { SalesPage } = await import("@/components/crm/module-pages");

    render(<SalesPage />);
    expect(await screen.findByText("Ravi Deshmukh")).toBeInTheDocument();
    expect(await screen.findByText("Kashmir Delight")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^edit$/i }));
    const dialog = await screen.findByRole("dialog");
    // The destination follows the chosen package and cannot be typed over.
    expect(within(dialog).getByDisplayValue("Kashmir")).toHaveAttribute("readonly");

    const numbers = within(dialog).getAllByRole("spinbutton");
    fireEvent.change(numbers[1]!, { target: { value: "90000" } });
    fireEvent.change(numbers[2]!, { target: { value: "30000" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /save sale/i }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Advance amount cannot exceed the sale amount.",
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    const writes = calls.filter((call) => call.method !== "GET");
    expect(writes).toHaveLength(1);
    expect(writes[0]?.url).toContain("/crm/sales/sale-001");
    const body = writes[0]?.body as Record<string, unknown>;
    expect(body).toMatchObject({
      customerName: "Ravi Deshmukh",
      packageId: "kashmir-delight",
      saleAmount: 90000,
      advanceAmount: 30000,
    });
    // Derived fields and display labels never travel back to the API.
    expect(Object.keys(body)).not.toContain("remainingAmount");
    expect(Object.keys(body)).not.toContain("paymentStatus");
    expect(Object.keys(body)).not.toContain("packageName");
    expect(Object.keys(body)).not.toContain("destination");
    expect(Object.keys(body)).not.toContain("id");

    // Retrying succeeds, closes the dialog and refreshes the list from the API.
    fireEvent.click(within(dialog).getByRole("button", { name: /save sale/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getAllByText("₹90,000").length).toBeGreaterThan(0));
    expect(
      calls.filter((call) => call.method === "GET" && call.url.endsWith("/crm/sales")),
    ).toHaveLength(2);
  });

  it("deletes a sale through the API and refreshes the list", async () => {
    await prepareToken();
    const calls: { url: string; method: string }[] = [];
    let sales = [apiSale];
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      calls.push({ url, method });
      if (url.endsWith("/crm/media")) return jsonResponse({ success: true, data: [] });
      if (url.endsWith("/crm/packages")) return jsonResponse({ success: true, data: [apiPackage] });
      if (url.endsWith("/crm/destinations")) {
        return jsonResponse({ success: true, data: [apiDestination] });
      }
      if (url.endsWith("/crm/sales") && method === "GET") {
        return jsonResponse({ success: true, data: sales });
      }
      if (url.endsWith("/crm/sales/sale-001") && method === "DELETE") {
        sales = [];
        return jsonResponse({ success: true, data: { id: "sale-001" } });
      }
      throw new Error(`Unexpected request ${method} ${url}`);
    });
    const { SalesPage } = await import("@/components/crm/module-pages");

    render(<SalesPage />);
    expect(await screen.findByText("Ravi Deshmukh")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /delete/i }));
    const confirm = await screen.findByRole("alertdialog");
    // API-mode copy makes clear the record is removed from the API, not a demo store.
    expect(confirm).toHaveTextContent("Dream Planet API");
    fireEvent.click(within(confirm).getByRole("button", { name: /delete sale/i }));

    expect(await screen.findByText("No sales match this view.")).toBeInTheDocument();
    const deletes = calls.filter((call) => call.method === "DELETE");
    expect(deletes).toHaveLength(1);
    expect(deletes[0]?.url).toContain("/crm/sales/sale-001");
    expect(
      calls.filter((call) => call.method === "GET" && call.url.endsWith("/crm/sales")),
    ).toHaveLength(2);
  });
});

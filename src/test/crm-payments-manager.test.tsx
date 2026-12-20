import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Pretend the CRM has Firebase configured so the Payments page talks to the API.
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

type PaymentFixture = {
  id: string;
  saleId: string;
  amount: number;
  method: string;
  paymentDate: string;
  reference: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
};

describe("PaymentsPage (API mode)", () => {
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

  // Shared catalogue responses plus whatever the test supplies for sales and receipts.
  function catalogMock(
    handler: (url: string, method: string, body: unknown) => Promise<Response | null>,
  ) {
    return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      if (url.endsWith("/crm/media")) return jsonResponse({ success: true, data: [] });
      if (url.endsWith("/crm/packages")) return jsonResponse({ success: true, data: [apiPackage] });
      if (url.endsWith("/crm/destinations")) {
        return jsonResponse({ success: true, data: [apiDestination] });
      }
      const handled = await handler(url, method, body);
      if (handled) return handled;
      throw new Error(`Unexpected request ${method} ${url}`);
    };
  }

  it("shows the load failure, retries, and then renders the derived booking balance", async () => {
    await prepareToken();
    let failPayments = true;
    fetchMock.mockImplementation(
      catalogMock(async (url) => {
        if (url.endsWith("/crm/sales")) return jsonResponse({ success: true, data: [apiSale] });
        if (!url.endsWith("/crm/payments")) return null;
        if (failPayments) {
          failPayments = false;
          return jsonResponse(
            {
              success: false,
              error: { code: "INTERNAL_ERROR", message: "Firestore is unavailable." },
            },
            500,
          );
        }
        return jsonResponse({ success: true, data: [apiPayment] });
      }),
    );
    const { PaymentsPage } = await import("@/components/crm/module-pages");

    render(<PaymentsPage />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Payments couldn't be loaded");
    expect(alert).toHaveTextContent("Firestore is unavailable.");

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));

    expect(await screen.findByText("Ravi Deshmukh")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    // One row per booking, labelled from the catalog and totalled from the sale plus its receipts.
    expect(screen.getByText("Kashmir Delight")).toBeInTheDocument();
    // Received (advance plus receipt) shows on the booking row and in the summary panel.
    expect(screen.getAllByText("₹50,000").length).toBeGreaterThan(0);
    expect(screen.getByText("of ₹80,000")).toBeInTheDocument();
    expect(screen.getAllByText("₹30,000").length).toBeGreaterThan(0);
    expect(screen.getByText("2026-03-05")).toBeInTheDocument();
    expect(screen.getByText("UPI")).toBeInTheDocument();
    expect(screen.getByText("Partially Paid")).toBeInTheDocument();
  });

  it("edits the receipt, rejects invalid amounts, and keeps the dialog open when the server refuses", async () => {
    await prepareToken();
    const calls: { url: string; method: string; body: unknown }[] = [];
    let payments: PaymentFixture[] = [apiPayment];
    let patchAttempts = 0;
    fetchMock.mockImplementation(async (input, init) => {
      const inner = catalogMock(async (url, method, body) => {
        if (url.endsWith("/crm/sales") && method === "GET") {
          return jsonResponse({ success: true, data: [apiSale] });
        }
        if (url.endsWith("/crm/payments") && method === "GET") {
          return jsonResponse({ success: true, data: payments });
        }
        if (url.endsWith("/crm/payments/payment-001") && method === "PATCH") {
          patchAttempts += 1;
          if (patchAttempts === 1) {
            return jsonResponse(
              {
                success: false,
                error: {
                  code: "VALIDATION_ERROR",
                  message: "Payment validation failed.",
                  details: [
                    {
                      path: "amount",
                      message: "Payment amount cannot exceed the outstanding balance (30000).",
                    },
                  ],
                },
              },
              400,
            );
          }
          const updated = { ...apiPayment, ...(body as object) };
          payments = [updated];
          return jsonResponse({ success: true, data: updated });
        }
        return null;
      });
      calls.push({
        url: String(input),
        method: init?.method ?? "GET",
        body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
      });
      return inner(input, init);
    });
    const { PaymentsPage } = await import("@/components/crm/module-pages");

    render(<PaymentsPage />);
    expect(await screen.findByText("Ravi Deshmukh")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^edit$/i }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Edit payment")).toBeInTheDocument();
    // The booking and the single receipt are shown read-only; only the receipt is editable.
    expect(within(dialog).getByDisplayValue("Ravi Deshmukh · Kashmir Delight")).toHaveAttribute(
      "readonly",
    );
    expect(within(dialog).getByDisplayValue("2026-03-05 · UPI")).toHaveAttribute("readonly");

    const amount = within(dialog).getByRole("spinbutton");
    fireEvent.change(amount, { target: { value: "0" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /save payment/i }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "Payment amount must be greater than zero.",
    );

    fireEvent.change(amount, { target: { value: "45.5" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /save payment/i }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "Payment amount must be a whole number of rupees.",
    );
    // Client-side validation never reaches the API.
    expect(calls.filter((call) => call.method !== "GET")).toHaveLength(0);

    fireEvent.change(amount, { target: { value: "45000" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /save payment/i }));
    await waitFor(() =>
      expect(within(dialog).getByRole("alert")).toHaveTextContent(
        "Payment amount cannot exceed the outstanding balance (30000).",
      ),
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    const writes = calls.filter((call) => call.method !== "GET");
    expect(writes).toHaveLength(1);
    expect(writes[0]?.url).toContain("/crm/payments/payment-001");
    const body = writes[0]?.body as Record<string, unknown>;
    expect(body).toEqual({
      saleId: "sale-001",
      amount: 45000,
      method: "UPI",
      paymentDate: "2026-03-05",
      reference: "UTR-8842",
      notes: "Second installment",
    });
    // Derived booking figures and labels never travel back to the API.
    for (const key of [
      "id",
      "customerName",
      "packageName",
      "totalAmount",
      "amountPaid",
      "remainingAmount",
      "status",
      "history",
    ]) {
      expect(Object.keys(body)).not.toContain(key);
    }

    // Retrying succeeds, closes the dialog and refreshes payments and sales from the API.
    fireEvent.click(within(dialog).getByRole("button", { name: /save payment/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getAllByText("₹65,000").length).toBeGreaterThan(0));
    expect(
      calls.filter((call) => call.method === "GET" && call.url.endsWith("/crm/payments")),
    ).toHaveLength(2);
    expect(
      calls.filter((call) => call.method === "GET" && call.url.endsWith("/crm/sales")),
    ).toHaveLength(2);
  });

  it("deletes a receipt through the API and recalculates the balance", async () => {
    await prepareToken();
    const calls: { url: string; method: string }[] = [];
    let payments: PaymentFixture[] = [apiPayment];
    fetchMock.mockImplementation(async (input, init) => {
      const inner = catalogMock(async (url, method) => {
        if (url.endsWith("/crm/sales") && method === "GET") {
          return jsonResponse({ success: true, data: [apiSale] });
        }
        if (url.endsWith("/crm/payments") && method === "GET") {
          return jsonResponse({ success: true, data: payments });
        }
        if (url.endsWith("/crm/payments/payment-001") && method === "DELETE") {
          payments = [];
          return jsonResponse({ success: true, data: { id: "payment-001" } });
        }
        return null;
      });
      calls.push({ url: String(input), method: init?.method ?? "GET" });
      return inner(input, init);
    });
    const { PaymentsPage } = await import("@/components/crm/module-pages");

    render(<PaymentsPage />);
    expect(await screen.findByText("Ravi Deshmukh")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /delete/i }));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("Delete payment of ₹30,000?");
    expect(confirm).toHaveTextContent("Dream Planet API");
    fireEvent.click(within(confirm).getByRole("button", { name: /delete payment/i }));

    expect(await screen.findByText("No payments match this view.")).toBeInTheDocument();
    const deletes = calls.filter((call) => call.method === "DELETE");
    expect(deletes).toHaveLength(1);
    expect(deletes[0]?.url).toContain("/crm/payments/payment-001");
    expect(
      calls.filter((call) => call.method === "GET" && call.url.endsWith("/crm/payments")),
    ).toHaveLength(2);
    expect(
      calls.filter((call) => call.method === "GET" && call.url.endsWith("/crm/sales")),
    ).toHaveLength(2);
  });

  it("targets the latest receipt when a booking has several and keeps earlier receipts on delete", async () => {
    await prepareToken();
    const calls: { url: string; method: string; body: unknown }[] = [];
    const older: PaymentFixture = { ...apiPayment };
    const newer: PaymentFixture = {
      ...apiPayment,
      id: "payment-002",
      amount: 15000,
      method: "Cash",
      paymentDate: "2026-03-18",
      reference: "RCPT-2",
      notes: "",
    };
    let payments: PaymentFixture[] = [older, newer];
    fetchMock.mockImplementation(async (input, init) => {
      const inner = catalogMock(async (url, method, body) => {
        if (url.endsWith("/crm/sales") && method === "GET") {
          return jsonResponse({ success: true, data: [apiSale] });
        }
        if (url.endsWith("/crm/payments") && method === "GET") {
          return jsonResponse({ success: true, data: payments });
        }
        if (url.endsWith("/crm/payments/payment-002") && method === "PATCH") {
          const updated = { ...newer, ...(body as object) };
          payments = [older, updated];
          return jsonResponse({ success: true, data: updated });
        }
        if (url.endsWith("/crm/payments/payment-002") && method === "DELETE") {
          payments = [older];
          return jsonResponse({ success: true, data: { id: "payment-002" } });
        }
        return null;
      });
      calls.push({
        url: String(input),
        method: init?.method ?? "GET",
        body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
      });
      return inner(input, init);
    });
    const { PaymentsPage } = await import("@/components/crm/module-pages");

    render(<PaymentsPage />);
    expect(await screen.findByText("Ravi Deshmukh")).toBeInTheDocument();
    // Advance plus both receipts, with the newest receipt as the headline payment.
    expect(screen.getAllByText("₹65,000").length).toBeGreaterThan(0);
    expect(screen.getByText("of ₹80,000")).toBeInTheDocument();
    expect(screen.getAllByText("₹15,000").length).toBeGreaterThan(0);
    expect(screen.getByText("2026-03-18")).toBeInTheDocument();
    expect(screen.getByText("Cash")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^edit$/i }));
    const dialog = await screen.findByRole("dialog");
    // A receipt picker plus the payment method picker.
    expect(within(dialog).getAllByRole("combobox")).toHaveLength(2);
    // The latest receipt is preselected for editing.
    expect(within(dialog).getByRole("spinbutton")).toHaveValue(15000);

    fireEvent.change(within(dialog).getByRole("spinbutton"), { target: { value: "20000" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /save payment/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    const patches = calls.filter((call) => call.method === "PATCH");
    expect(patches).toHaveLength(1);
    expect(patches[0]?.url).toContain("/crm/payments/payment-002");
    expect(patches[0]?.body).toEqual({
      saleId: "sale-001",
      amount: 20000,
      method: "Cash",
      paymentDate: "2026-03-18",
      reference: "RCPT-2",
      notes: "",
    });
    await waitFor(() => expect(screen.getAllByText("₹70,000").length).toBeGreaterThan(0));
    expect(screen.getAllByText("₹10,000").length).toBeGreaterThan(0);

    // Deleting now removes only the latest receipt; the earlier one keeps the row alive.
    fireEvent.click(screen.getByRole("button", { name: /delete/i }));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("Delete payment of ₹20,000?");
    expect(confirm).toHaveTextContent("This removes the latest receipt for Ravi Deshmukh.");
    fireEvent.click(within(confirm).getByRole("button", { name: /delete payment/i }));

    await waitFor(() =>
      expect(
        calls.filter(
          (call) => call.method === "DELETE" && call.url.endsWith("/crm/payments/payment-002"),
        ),
      ).toHaveLength(1),
    );
    // The remaining receipt puts the balance back at the earlier amount.
    await waitFor(() => expect(screen.getAllByText("₹50,000").length).toBeGreaterThan(0));
    expect(screen.getByText("of ₹80,000")).toBeInTheDocument();
    expect(screen.getAllByText("₹30,000").length).toBeGreaterThan(0);
    expect(screen.queryByText("No payments match this view.")).not.toBeInTheDocument();
  });
});

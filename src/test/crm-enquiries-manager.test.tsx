import { fireEvent, render, screen, within } from "@testing-library/react";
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
});

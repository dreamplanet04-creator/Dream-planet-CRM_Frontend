import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Pretend the CRM has Firebase configured so Form Settings talks to the API.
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

const apiGeneralForm = {
  id: "general",
  name: "General enquiry",
  usedOn: "/plan, /contact, package pages",
  heading: "Tell us the dream.",
  description: "Share a few details and our planners will shape an itinerary around you.",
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
  successMessage: "Thank you! For a quick reply, please call or WhatsApp us.",
  popupEnabled: true,
  popupHeading: "A journey shaped around you.",
  popupDescription: "Tell us what inspires you.",
  active: true,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
};

const apiCorporateForm = {
  ...apiGeneralForm,
  id: "corporate",
  name: "Corporate Travel enquiry",
  usedOn: "/experiences/corporate",
  heading: "Corporate Travel enquiry",
  fields: [
    {
      key: "name",
      label: "Contact person name",
      kind: "input",
      placeholder: "Your full name",
      help: "",
      required: true,
      options: [],
    },
  ],
  active: false,
};

describe("FormSettingsPage (API mode)", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.resetModules();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function prepareToken(): Promise<void> {
    const { setTokenProvider } = await import("@/lib/crm/api-client");
    setTokenProvider(async () => "id-token");
  }

  it("shows the load failure instead of demo forms, then renders the API form on retry", async () => {
    await prepareToken();
    let failForms = true;
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (!url.endsWith("/crm/form-settings")) throw new Error(`Unexpected request ${url}`);
      if (failForms) {
        failForms = false;
        return jsonResponse(
          {
            success: false,
            error: { code: "INTERNAL_ERROR", message: "Firestore is unavailable." },
          },
          500,
        );
      }
      return jsonResponse({ success: true, data: [apiGeneralForm] });
    });
    const { FormSettingsPage } = await import("@/components/crm/form-settings");

    render(<FormSettingsPage />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Form settings couldn't be loaded");
    expect(alert).toHaveTextContent("Firestore is unavailable.");
    // API mode never falls back to the demo seed forms or browser storage.
    expect(
      screen.queryByRole("button", { name: "Corporate Travel enquiry" }),
    ).not.toBeInTheDocument();
    expect(window.localStorage.getItem("dream-planet-crm:v1")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));

    expect(await screen.findByRole("button", { name: "General enquiry" })).toBeInTheDocument();
    expect(screen.getByDisplayValue("Tell us the dream.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("saves edited fields and the active toggle in one PATCH and refreshes", async () => {
    await prepareToken();
    let saved = apiGeneralForm;
    const writes: { method: string; url: string; body: unknown }[] = [];
    let gets = 0;
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      if (url.endsWith("/crm/form-settings") && method === "GET") {
        gets += 1;
        return jsonResponse({ success: true, data: [saved] });
      }
      if (url.endsWith("/crm/form-settings/general") && method === "PATCH") {
        writes.push({ method, url, body });
        saved = { ...saved, ...(body as object) };
        return jsonResponse({ success: true, data: saved });
      }
      throw new Error(`Unexpected request ${method} ${url}`);
    });
    const { FormSettingsPage } = await import("@/components/crm/form-settings");

    render(<FormSettingsPage />);
    const headingInput = await screen.findByDisplayValue("Tell us the dream.");
    const saveButton = screen.getByRole("button", { name: "Save settings" });
    expect(saveButton).toBeDisabled();

    fireEvent.change(headingInput, { target: { value: "Plan your dream trip" } });
    fireEvent.change(screen.getByLabelText("name label"), { target: { value: "Full name" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Active on the website" }));
    fireEvent.click(saveButton);

    await waitFor(() => expect(writes).toHaveLength(1));
    const payload = writes[0]?.body as Record<string, unknown>;
    expect(writes[0]?.method).toBe("PATCH");
    expect(writes[0]?.url).toContain("/crm/form-settings/general");
    expect(payload).toMatchObject({ heading: "Plan your dream trip", active: false });
    expect("id" in payload).toBe(false);
    // Field properties the page doesn't edit (kind, options) round-trip untouched.
    expect(payload["fields"]).toEqual([
      {
        key: "name",
        label: "Full name",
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

    // The list is reloaded after the save and shows the stored values.
    await waitFor(() => expect(gets).toBe(2));
    expect(await screen.findByDisplayValue("Plan your dream trip")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save settings" })).toBeDisabled(),
    );
  });

  it("shows the server validation message and keeps the edited draft when saving fails", async () => {
    await prepareToken();
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/crm/form-settings") && method === "GET") {
        return jsonResponse({ success: true, data: [apiGeneralForm] });
      }
      if (url.endsWith("/crm/form-settings/general") && method === "PATCH") {
        return jsonResponse(
          {
            success: false,
            error: {
              code: "VALIDATION_ERROR",
              message: "Body validation failed.",
              details: [{ path: "fields.0.label", message: "Field label is required." }],
            },
          },
          400,
        );
      }
      throw new Error(`Unexpected request ${method} ${url}`);
    });
    const { FormSettingsPage } = await import("@/components/crm/form-settings");

    render(<FormSettingsPage />);
    const headingInput = await screen.findByDisplayValue("Tell us the dream.");
    fireEvent.change(headingInput, { target: { value: "Edited heading" } });
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Field label is required.");
    // Nothing typed is lost and Save is usable again for a retry.
    expect(screen.getByDisplayValue("Edited heading")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save settings" })).toBeEnabled();
  });

  it("creates the default forms from the empty state through the API", async () => {
    await prepareToken();
    let forms: unknown[] = [];
    let postCount = 0;
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (!url.endsWith("/crm/form-settings")) {
        throw new Error(`Unexpected request ${method} ${url}`);
      }
      if (method === "GET") return jsonResponse({ success: true, data: forms });
      if (method === "POST") {
        postCount += 1;
        const created: unknown = JSON.parse(String(init?.body));
        forms = [...forms, created];
        return jsonResponse({ success: true, data: created }, 201);
      }
      throw new Error(`Unexpected request ${method} ${url}`);
    });
    const { FormSettingsPage } = await import("@/components/crm/form-settings");

    render(<FormSettingsPage />);
    expect(await screen.findByText("No form settings yet")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Restore defaults" }));

    expect(await screen.findByRole("button", { name: "General enquiry" })).toBeInTheDocument();
    expect(postCount).toBe(7);
    expect(screen.getByRole("button", { name: /corporate travel enquiry/i })).toBeInTheDocument();
  });

  it("asks before discarding unsaved edits when switching forms", async () => {
    await prepareToken();
    const writes: string[] = [];
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (method !== "GET") writes.push(method);
      if (url.endsWith("/crm/form-settings") && method === "GET") {
        return jsonResponse({ success: true, data: [apiGeneralForm, apiCorporateForm] });
      }
      throw new Error(`Unexpected request ${method} ${url}`);
    });
    const { FormSettingsPage } = await import("@/components/crm/form-settings");

    render(<FormSettingsPage />);
    const headingInput = await screen.findByDisplayValue("Tell us the dream.");
    fireEvent.change(headingInput, { target: { value: "Unsaved heading" } });

    fireEvent.click(screen.getByRole("button", { name: /corporate travel enquiry/i }));
    expect(await screen.findByText("Discard unsaved changes?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Discard changes" }));

    expect(await screen.findByDisplayValue("Corporate Travel enquiry")).toBeInTheDocument();
    expect(writes).toEqual([]);
  });
});

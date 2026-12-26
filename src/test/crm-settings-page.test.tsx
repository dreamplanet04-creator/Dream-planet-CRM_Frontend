import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Pretend the CRM has Firebase configured so General Settings talks to the API.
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

const MEDIA_URL = "https://cdn.dreamplanet.test/media/site/hero/hero.jpg";

const mediaRecord = {
  key: "hero",
  objectKey: "media/site/hero/hero.jpg",
  url: MEDIA_URL,
  kind: "image",
  contentType: "image/jpeg",
  published: true,
};

const apiSettings = {
  id: "general",
  business: {
    name: "Dream Planet Travel Agency",
    tagline: "Travel for your soul",
    phone: "8390880831",
    otherPhones: "8983269562, 8850796538",
    email: "info@dreamplanettravel.in",
    address: "Virar West, Maharashtra",
    whatsapp: "918390880831",
    website: "www.dreamplanettravel.in",
  },
  social: {
    instagram: "https://instagram.com/dreamplanet",
    facebook: "",
    youtube: "",
    other: [{ label: "Travel blog", url: "https://blog.dreamplanet.test" }],
  },
  seo: {
    title: "Dream Planet — Travel for your soul",
    description: "Cinematic journeys planned personally from Virar West.",
    image: "hero",
  },
  website: {
    headerCtaLabel: "Plan Your Trip",
    headerCtaLink: "/plan",
    headerPhone: "8390880831",
    footerDescription: "Journeys planned personally from Virar West.",
    footerCopyright: "© 2026 Dream Planet Travel Agency",
    services: ["Group Tours", "Forex"],
    popupEnabled: true,
    popupDelaySeconds: 8,
    popupHeading: "A journey shaped around you.",
    popupDescription: "Tell us what inspires you.",
  },
  updatedAt: "2026-01-02T00:00:00.000Z",
};

describe("GeneralSettingsPage (API mode)", () => {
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

  it("shows the load failure instead of demo settings, then renders the API settings on retry", async () => {
    await prepareToken();
    let failSettings = true;
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/crm/media") && method === "GET") {
        return jsonResponse({ success: true, data: [mediaRecord] });
      }
      if (url.endsWith("/crm/settings") && method === "GET") {
        if (failSettings) {
          failSettings = false;
          return jsonResponse(
            {
              success: false,
              error: { code: "INTERNAL_ERROR", message: "Firestore is unavailable." },
            },
            500,
          );
        }
        return jsonResponse({ success: true, data: apiSettings });
      }
      throw new Error(`Unexpected request ${method} ${url}`);
    });
    const { GeneralSettingsPage } = await import("@/components/crm/general-settings");

    render(<GeneralSettingsPage />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("General settings couldn't be loaded");
    expect(alert).toHaveTextContent("Firestore is unavailable.");
    // API mode never falls back to the demo seed settings or browser storage.
    expect(screen.queryByDisplayValue("Dream Planet Travel Agency")).not.toBeInTheDocument();
    expect(window.localStorage.getItem("dream-planet-crm:v1")).toBeNull();
    // Demo-only reset tools stay hidden while the CRM runs on the API.
    expect(screen.queryByRole("button", { name: "Reset Demo Data" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));

    expect(
      await screen.findByDisplayValue("Dream Planet — Travel for your soul"),
    ).toBeInTheDocument();
    expect(screen.getByDisplayValue("Dream Planet Travel Agency")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    // The SEO media key resolves to its R2 URL, so the image field offers a change.
    expect(screen.getByRole("button", { name: "Change image" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "SEO image" })).toHaveAttribute("src", MEDIA_URL);
  });

  it("saves trimmed groups with the SEO media key in one PATCH and refreshes", async () => {
    await prepareToken();
    let saved = apiSettings;
    const writes: { method: string; url: string; body: unknown }[] = [];
    let gets = 0;
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      if (url.endsWith("/crm/media") && method === "GET") {
        return jsonResponse({ success: true, data: [mediaRecord] });
      }
      if (url.endsWith("/crm/settings") && method === "GET") {
        gets += 1;
        return jsonResponse({ success: true, data: saved });
      }
      if (url.endsWith("/crm/settings") && method === "PATCH") {
        writes.push({ method, url, body });
        saved = { ...saved, ...(body as object) };
        return jsonResponse({ success: true, data: saved });
      }
      throw new Error(`Unexpected request ${method} ${url}`);
    });
    const { GeneralSettingsPage } = await import("@/components/crm/general-settings");

    render(<GeneralSettingsPage />);
    const nameInput = await screen.findByDisplayValue("Dream Planet Travel Agency");
    const saveButton = screen.getByRole("button", { name: "Save settings" });
    expect(saveButton).toBeDisabled();
    expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();

    fireEvent.change(nameInput, { target: { value: "  Dream Planet Travels  " } });
    fireEvent.click(screen.getByRole("switch", { name: "Show the website popup" }));
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    expect(saveButton).toBeEnabled();
    fireEvent.click(saveButton);

    await waitFor(() => expect(writes).toHaveLength(1));
    const payload = writes[0]?.body as Record<string, unknown>;
    expect(writes[0]?.method).toBe("PATCH");
    expect(writes[0]?.url).toContain("/crm/settings");
    expect(payload["business"]).toMatchObject({ name: "Dream Planet Travels" });
    expect(payload["website"]).toMatchObject({
      popupEnabled: false,
      popupDelaySeconds: 8,
      services: ["Group Tours", "Forex"],
    });
    // The SEO image goes back as its media key, never as the resolved R2 URL.
    expect(payload["seo"]).toMatchObject({ image: "hero" });
    expect(JSON.stringify(payload)).not.toContain(MEDIA_URL);
    expect(Object.keys(payload).sort()).toEqual(["business", "seo", "social", "website"]);

    // The document is reloaded after the save and shows the stored values.
    await waitFor(() => expect(gets).toBe(2));
    expect(await screen.findByDisplayValue("Dream Planet Travels")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save settings" })).toBeDisabled(),
    );
    expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();
  });

  it("shows the server validation messages and keeps the edited draft when saving fails", async () => {
    await prepareToken();
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/crm/media") && method === "GET") {
        return jsonResponse({ success: true, data: [mediaRecord] });
      }
      if (url.endsWith("/crm/settings") && method === "GET") {
        return jsonResponse({ success: true, data: apiSettings });
      }
      if (url.endsWith("/crm/settings") && method === "PATCH") {
        return jsonResponse(
          {
            success: false,
            error: {
              code: "VALIDATION_ERROR",
              message: "Body validation failed.",
              details: [
                { path: "seo.title", message: "SEO title is required." },
                {
                  path: "website.popupDelaySeconds",
                  message: "Popup delay must be 120 seconds or less.",
                },
              ],
            },
          },
          422,
        );
      }
      throw new Error(`Unexpected request ${method} ${url}`);
    });
    const { GeneralSettingsPage } = await import("@/components/crm/general-settings");

    render(<GeneralSettingsPage />);
    const delayInput = await screen.findByLabelText(/Popup delay \(seconds\)/);
    fireEvent.change(delayInput, { target: { value: "30" } });
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));

    expect(await screen.findByText("SEO title is required.")).toBeInTheDocument();
    expect(screen.getByText("Popup delay must be 120 seconds or less.")).toBeInTheDocument();
    // Nothing typed is lost and Save is usable again for a retry.
    expect(screen.getByDisplayValue("30")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save settings" })).toBeEnabled();
  });

  it("validates required fields before sending anything to the API", async () => {
    await prepareToken();
    const writes: string[] = [];
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (method !== "GET") writes.push(`${method} ${url}`);
      if (url.endsWith("/crm/media") && method === "GET") {
        return jsonResponse({ success: true, data: [mediaRecord] });
      }
      if (url.endsWith("/crm/settings") && method === "GET") {
        return jsonResponse({ success: true, data: apiSettings });
      }
      throw new Error(`Unexpected request ${method} ${url}`);
    });
    const { GeneralSettingsPage } = await import("@/components/crm/general-settings");

    render(<GeneralSettingsPage />);
    const emailInput = await screen.findByLabelText(/^Email/);
    fireEvent.change(emailInput, { target: { value: "not-an-email" } });
    fireEvent.change(screen.getByLabelText(/Popup delay \(seconds\)/), {
      target: { value: "500" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));

    expect(
      await screen.findByText("Business email must be a valid email address."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Enter a whole number of seconds between 0 and 120."),
    ).toBeInTheDocument();
    expect(writes).toEqual([]);
    expect(screen.getByDisplayValue("not-an-email")).toBeInTheDocument();
  });

  it("restores the defaults through the API after confirmation", async () => {
    await prepareToken();
    let saved = {
      ...apiSettings,
      business: { ...apiSettings.business, name: "Edited business name" },
    };
    let gets = 0;
    const posts: { url: string; body: unknown }[] = [];
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      if (url.endsWith("/crm/media") && method === "GET") {
        return jsonResponse({ success: true, data: [mediaRecord] });
      }
      if (url.endsWith("/crm/settings") && method === "GET") {
        gets += 1;
        return jsonResponse({ success: true, data: saved });
      }
      if (url.endsWith("/crm/settings/restore-defaults") && method === "POST") {
        posts.push({ url, body });
        saved = apiSettings;
        return jsonResponse({ success: true, data: saved });
      }
      throw new Error(`Unexpected request ${method} ${url}`);
    });
    const { GeneralSettingsPage } = await import("@/components/crm/general-settings");

    render(<GeneralSettingsPage />);
    expect(await screen.findByDisplayValue("Edited business name")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Restore defaults" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Restore default settings?")).toBeInTheDocument();
    expect(posts).toEqual([]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Restore defaults" }));

    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]?.url).toContain("/crm/settings/restore-defaults");
    expect(posts[0]?.body).toEqual({});
    await waitFor(() => expect(gets).toBe(2));
    expect(await screen.findByDisplayValue("Dream Planet Travel Agency")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("Edited business name")).not.toBeInTheDocument();
  });
});

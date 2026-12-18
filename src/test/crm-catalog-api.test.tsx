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
});

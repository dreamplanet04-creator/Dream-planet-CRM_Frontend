import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Pretend the CRM has Firebase configured so the Reviews manager talks to the API.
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

const apiReview = {
  id: "rev-001",
  name: "Neha Kulkarni",
  rating: 5,
  title: "A week in paradise",
  text: "Dal Lake at sunrise was unforgettable.",
  destinationId: "kashmir",
  images: [],
  status: "pending",
  featured: false,
  createdAt: "2026-01-02T09:00:00.000Z",
  updatedAt: "2026-01-02T09:00:00.000Z",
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
  updatedAt: "2026-01-02T00:00:00.000Z",
};

describe("ReviewsManager (API mode)", () => {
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

  it("shows the load failure, retries, and then renders the review row", async () => {
    await prepareToken();
    let failReviews = true;
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/crm/media")) return jsonResponse({ success: true, data: [] });
      if (url.endsWith("/crm/destinations")) return jsonResponse({ success: true, data: [] });
      if (url.endsWith("/crm/reviews")) {
        if (failReviews) {
          failReviews = false;
          return jsonResponse(
            {
              success: false,
              error: { code: "INTERNAL_ERROR", message: "Firestore is unavailable." },
            },
            500,
          );
        }
        return jsonResponse({ success: true, data: [apiReview] });
      }
      throw new Error(`Unexpected request ${url}`);
    });
    const { ReviewsManager } = await import("@/components/crm/crud-modules");

    render(<ReviewsManager />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Reviews couldn't be loaded");
    expect(alert).toHaveTextContent("Firestore is unavailable.");

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));

    expect(await screen.findByText("Neha Kulkarni")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("pending")).toBeInTheDocument();
  });

  it("approves, features and deletes a review through the API", async () => {
    await prepareToken();
    const writes: { method: string; url: string; body: unknown }[] = [];
    let reviews = [apiReview];
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      if (method !== "GET") writes.push({ method, url, body });
      if (url.endsWith("/crm/media")) return jsonResponse({ success: true, data: [] });
      if (url.endsWith("/crm/destinations")) return jsonResponse({ success: true, data: [] });
      if (url.endsWith("/crm/reviews") && method === "GET") {
        return jsonResponse({ success: true, data: reviews });
      }
      if (url.endsWith("/crm/reviews/rev-001") && method === "PATCH") {
        reviews = reviews.map((review) => ({ ...review, ...(body as object) }));
        return jsonResponse({ success: true, data: reviews[0] });
      }
      if (url.endsWith("/crm/reviews/rev-001") && method === "DELETE") {
        reviews = [];
        return jsonResponse({ success: true, data: { id: "rev-001" } });
      }
      throw new Error(`Unexpected request ${method} ${url}`);
    });
    const { ReviewsManager } = await import("@/components/crm/crud-modules");

    render(<ReviewsManager />);
    expect(await screen.findByText("Neha Kulkarni")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^approve$/i }));
    expect(await screen.findByText("published")).toBeInTheDocument();
    expect(writes[0]).toMatchObject({
      method: "PATCH",
      body: { status: "published" },
    });
    expect(writes[0]?.url).toContain("/crm/reviews/rev-001");
    // A published review no longer offers Approve.
    expect(screen.queryByRole("button", { name: /^approve$/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^feature$/i }));
    expect(await screen.findByRole("button", { name: /^unfeature$/i })).toBeInTheDocument();
    expect(writes[1]).toMatchObject({ method: "PATCH", body: { featured: true } });
    // Moderation writes only send the field that changed.
    expect(Object.keys(writes[1]?.body as object)).toEqual(["featured"]);

    fireEvent.click(screen.getByRole("button", { name: /delete/i }));
    const confirm = await screen.findByRole("alertdialog");
    fireEvent.click(within(confirm).getByRole("button", { name: /delete review/i }));
    expect(await screen.findByText("No reviews match this view.")).toBeInTheDocument();
    expect(writes[2]).toMatchObject({ method: "DELETE" });
    expect(writes[2]?.url).toContain("/crm/reviews/rev-001");
  });

  it("keeps the add dialog open and shows the validation message when the API rejects a new review", async () => {
    await prepareToken();
    const writes: { method: string; body: unknown }[] = [];
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/crm/media")) return jsonResponse({ success: true, data: [] });
      if (url.endsWith("/crm/destinations")) {
        return jsonResponse({ success: true, data: [apiDestination] });
      }
      if (url.endsWith("/crm/reviews") && method === "GET") {
        return jsonResponse({ success: true, data: [apiReview] });
      }
      if (url.endsWith("/crm/reviews") && method === "POST") {
        writes.push({
          method,
          body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
        });
        return jsonResponse(
          {
            success: false,
            error: {
              code: "VALIDATION_ERROR",
              message: "Review validation failed.",
              details: [{ path: "title", message: "Title is too long." }],
            },
          },
          400,
        );
      }
      throw new Error(`Unexpected request ${method} ${url}`);
    });
    const { ReviewsManager } = await import("@/components/crm/crud-modules");

    render(<ReviewsManager />);
    expect(await screen.findByText("Neha Kulkarni")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /add review/i }));
    const dialog = await screen.findByRole("dialog");
    const textboxes = within(dialog).getAllByRole("textbox");
    fireEvent.change(textboxes[0]!, { target: { value: "New Traveller" } });
    fireEvent.change(textboxes[1]!, { target: { value: "Loved every day" } });
    fireEvent.change(textboxes[2]!, { target: { value: "The houseboat stay was lovely." } });
    fireEvent.click(within(dialog).getByRole("button", { name: /add review/i }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Title is too long.");
    // The dialog stays open so the admin can fix the field and resubmit.
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({
      method: "POST",
      body: {
        name: "New Traveller",
        rating: 5,
        title: "Loved every day",
        text: "The houseboat stay was lovely.",
        destinationId: "kashmir",
        images: [],
        status: "pending",
        featured: false,
      },
    });
  });
});

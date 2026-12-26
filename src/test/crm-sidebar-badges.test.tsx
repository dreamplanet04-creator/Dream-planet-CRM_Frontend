import type { ReactNode } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Pretend the CRM has Firebase configured so the sidebar badges read the Dream
// Planet API. The demo-mode test flips the flag off to exercise the browser store.
const auth = vi.hoisted(() => ({ enabled: true }));

vi.mock("@/lib/crm/auth", () => ({
  isFirebaseAuthEnabled: () => auth.enabled,
  onSessionEnded: () => () => {},
  signOut: async () => {},
  useSession: () => ({ name: "Priya Nair", email: "priya@dreamplanet.test", role: "Admin" }),
}));

// The sidebar only links and reads the current pathname; plain anchors and a fixed
// pathname keep this test free of a real router.
vi.mock("@tanstack/react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-router")>();
  const { createElement } = await import("react");
  type LinkProps = { to: string; children?: ReactNode; [key: string]: unknown };
  const Link = ({ to, children, ...rest }: LinkProps) =>
    createElement("a", { href: to, ...rest }, children);
  const state = { location: { pathname: "/dashboard" } };
  return {
    ...actual,
    Link,
    useNavigate: () => vi.fn(async () => undefined),
    useRouterState: (options?: { select?: (snapshot: typeof state) => unknown }) =>
      options?.select ? options.select(state) : state,
  };
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const ok = (data: unknown) => jsonResponse({ success: true, data });

const enquiry = (id: string, status: string) => ({
  id,
  type: "Package enquiry",
  name: `Traveller ${id}`,
  phone: "+91 90000 00001",
  email: `${id}@example.test`,
  destinationId: "kashmir",
  packageId: "",
  status,
  fields: [],
  message: "Planning a trip.",
  notes: [],
  followUpDate: "",
  submittedAt: "2026-02-01T09:00:00.000Z",
});

const review = (id: string, status: string) => ({
  id,
  name: `Traveller ${id}`,
  rating: 5,
  title: "Wonderful trip",
  text: "Loved every day of it.",
  destinationId: "kashmir",
  images: [],
  status,
  featured: false,
  createdAt: "2026-02-01T09:00:00.000Z",
});

/** Three new enquiries among four, and two pending reviews among three. */
const ENQUIRIES = [
  enquiry("enq-101", "New"),
  enquiry("enq-102", "New"),
  enquiry("enq-103", "New"),
  enquiry("enq-104", "Contacted"),
];

const REVIEWS = [
  review("rev-201", "pending"),
  review("rev-202", "pending"),
  review("rev-203", "published"),
];

/** Serves the two catalogs the badges read plus the sidebar logo's media list. */
function apiRoutes(
  rows: { enquiries: unknown[]; reviews: unknown[] } = { enquiries: ENQUIRIES, reviews: REVIEWS },
) {
  return async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    if (url.endsWith("/crm/media")) return ok([]);
    if (url.endsWith("/crm/enquiries")) return ok(rows.enquiries);
    if (url.endsWith("/crm/reviews")) return ok(rows.reviews);
    throw new Error(`Unexpected request ${url}`);
  };
}

/** Text of the badge rendered next to a nav item, or null when there is none. */
const badgeFor = (title: string) => {
  const link = screen.getByRole("link", { name: title });
  return link.closest("li")?.querySelector('[data-sidebar="menu-badge"]')?.textContent ?? null;
};

const allBadges = () => Array.from(document.querySelectorAll('[data-sidebar="menu-badge"]'));

describe("AppSidebar badges (API mode)", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    auth.enabled = true;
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

  async function renderSidebar(): Promise<void> {
    const { AppSidebar } = await import("@/components/crm/app-sidebar");
    // Imported after `resetModules()` so the provider shares the sidebar's context.
    const { SidebarProvider } = await import("@/components/ui/sidebar");
    render(
      <SidebarProvider>
        <AppSidebar />
      </SidebarProvider>,
    );
  }

  it("shows the API's new-enquiry and pending-review counts", async () => {
    await prepareToken();
    fetchMock.mockImplementation(apiRoutes());

    await renderSidebar();

    // Nothing is counted until the catalogs resolve: no demo figure flashes first.
    expect(allBadges()).toHaveLength(0);

    await waitFor(() => expect(badgeFor("Enquiries")).toBe("3"));
    expect(badgeFor("Reviews")).toBe("2");
    // Items without anything waiting carry no badge at all.
    expect(badgeFor("Packages")).toBeNull();
    expect(badgeFor("Dashboard")).toBeNull();
    expect(screen.getByRole("link", { name: "Enquiries" })).toHaveAttribute("href", "/enquiries");
    expect(screen.getByRole("link", { name: "Reviews" })).toHaveAttribute("href", "/reviews");
  });

  it("hides the enquiry badge when nothing needs attention", async () => {
    await prepareToken();
    fetchMock.mockImplementation(
      apiRoutes({
        enquiries: [enquiry("enq-101", "Contacted"), enquiry("enq-102", "Closed")],
        reviews: [review("rev-201", "pending")],
      }),
    );

    await renderSidebar();

    // The review badge proves the catalogs resolved; enquiries stay unbadged.
    await waitFor(() => expect(badgeFor("Reviews")).toBe("1"));
    expect(badgeFor("Enquiries")).toBeNull();
    expect(allBadges()).toHaveLength(1);
  });

  it("shows no badges at all when no enquiry is new and no review is pending", async () => {
    await prepareToken();
    fetchMock.mockImplementation(
      apiRoutes({
        enquiries: [enquiry("enq-101", "Converted")],
        reviews: [review("rev-201", "published")],
      }),
    );

    await renderSidebar();

    await waitFor(() => {
      const urls = fetchMock.mock.calls.map(([input]) => String(input));
      expect(urls.some((url) => url.endsWith("/crm/reviews"))).toBe(true);
    });
    expect(allBadges()).toHaveLength(0);
  });
});

describe("AppSidebar badges (demo mode)", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    auth.enabled = false;
    vi.resetModules();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("counts the browser's demo store and never requests the catalogs", async () => {
    const { createSeed } = await import("@/lib/crm/seed");
    const seed = createSeed();
    const { AppSidebar } = await import("@/components/crm/app-sidebar");
    const { SidebarProvider } = await import("@/components/ui/sidebar");

    render(
      <SidebarProvider>
        <AppSidebar />
      </SidebarProvider>,
    );

    const newEnquiries = seed.enquiries.filter((item) => item.status === "New").length;
    const pendingReviews = seed.reviews.filter((item) => item.status === "pending").length;
    expect(newEnquiries).toBeGreaterThan(0);
    expect(pendingReviews).toBeGreaterThan(0);

    await waitFor(() => expect(badgeFor("Enquiries")).toBe(String(newEnquiries)));
    expect(badgeFor("Reviews")).toBe(String(pendingReviews));

    const urls = fetchMock.mock.calls.map(([input]) => String(input));
    expect(urls.some((url) => url.includes("/crm/enquiries"))).toBe(false);
    expect(urls.some((url) => url.includes("/crm/reviews"))).toBe(false);
  });
});


import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const RANGE = { from: "2026-06-01", to: "2026-06-07" };

const apiSummary = {
  range: RANGE,
  trackingStarted: true,
  totals: {
    visits: 7,
    uniqueVisitors: 4,
    pageViews: 9,
    loggedInUsers: 2,
    newVisitors: 1,
    returningVisitors: 3,
  },
};

const apiDaily = {
  range: RANGE,
  days: [
    { date: "2026-06-01", visitors: 1, pageViews: 2 },
    { date: "2026-06-02", visitors: 3, pageViews: 4 },
  ],
};

const apiUsers = {
  range: RANGE,
  total: 2,
  users: [
    {
      id: "u-asha",
      name: "Asha Verma",
      email: "asha@example.com",
      status: "New",
      pageViews: 3,
      firstSeenAt: "2026-06-02T10:00:00.000Z",
      lastSeenAt: "2026-06-02T12:30:00.000Z",
    },
    {
      id: "u-rahul",
      name: "Rahul Nair",
      email: "rahul@example.com",
      status: "Returning",
      pageViews: 6,
      firstSeenAt: "2026-05-20T08:00:00.000Z",
      lastSeenAt: "2026-06-07T09:15:00.000Z",
    },
  ],
};

const apiPopular = {
  range: RANGE,
  destinations: [{ slug: "kashmir", name: "Kashmir", views: 2 }],
  packages: [{ slug: "kashmir-delight", title: "Kashmir Delight", views: 1 }],
};

const emptySummary = {
  range: RANGE,
  trackingStarted: false,
  totals: {
    visits: 0,
    uniqueVisitors: 0,
    pageViews: 0,
    loggedInUsers: 0,
    newVisitors: 0,
    returningVisitors: 0,
  },
};

const emptyDaily = {
  range: RANGE,
  days: [
    { date: "2026-06-01", visitors: 0, pageViews: 0 },
    { date: "2026-06-02", visitors: 0, pageViews: 0 },
  ],
};

const ok = (data: unknown) => jsonResponse({ success: true, data });

/** Answers the four analytics endpoints from one payload set. */
function analyticsRoutes(payload: {
  summary?: unknown;
  daily?: unknown;
  users?: unknown;
  popular?: unknown;
}) {
  return async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    if (url.includes("/crm/analytics/summary")) return ok(payload.summary ?? apiSummary);
    if (url.includes("/crm/analytics/daily")) return ok(payload.daily ?? apiDaily);
    if (url.includes("/crm/analytics/users")) return ok(payload.users ?? apiUsers);
    if (url.includes("/crm/analytics/popular")) return ok(payload.popular ?? apiPopular);
    throw new Error(`Unexpected request ${url}`);
  };
}

describe("WebsiteVisitorsPage (API mode)", () => {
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

  async function renderPage() {
    const { WebsiteVisitorsPage } = await import("@/components/crm/website-visitors");
    render(<WebsiteVisitorsPage />);
  }

  it("shows loading, then the live metrics and endpoints for the default 7-day window", async () => {
    await prepareToken();
    fetchMock.mockImplementation(analyticsRoutes({}));

    await renderPage();

    expect(screen.getByRole("status")).toHaveTextContent("Loading website analytics…");

    expect(await screen.findByText("Total visits")).toBeInTheDocument();
    const metric = (label: string) =>
      screen.getByText(label, { selector: "p" }).nextElementSibling?.textContent;
    expect(metric("Total visits")).toBe("7");
    expect(metric("Unique visitors")).toBe("4");
    expect(metric("Page views")).toBe("9");
    expect(metric("Logged-in users")).toBe("2");
    expect(metric("New / returning")).toBe("1 / 3");
    expect(screen.getByText("Daily activity")).toBeInTheDocument();

    // Every report is requested for the same explicit UTC day window.
    const { lastDaysRange } = await import("@/lib/crm/analytics");
    const range = lastDaysRange(7);
    const query = `?from=${range.from}&to=${range.to}`;
    const urls = fetchMock.mock.calls.map(([input]) => String(input));
    for (const endpoint of ["summary", "daily", "users", "popular"]) {
      expect(urls.some((url) => url.endsWith(`/crm/analytics/${endpoint}${query}`))).toBe(true);
    }
  });

  it("lists signed-in users and popular content, and filters users with the search box", async () => {
    await prepareToken();
    fetchMock.mockImplementation(analyticsRoutes({}));

    await renderPage();

    expect(await screen.findByText("Asha Verma")).toBeInTheDocument();
    expect(screen.getByText("asha@example.com")).toBeInTheDocument();
    expect(screen.getByText("Rahul Nair")).toBeInTheDocument();
    expect(screen.getByText("New")).toBeInTheDocument();
    expect(screen.getByText("Returning")).toBeInTheDocument();
    expect(screen.getByText("Kashmir")).toBeInTheDocument();
    expect(screen.getByText("Kashmir Delight")).toBeInTheDocument();
    expect(screen.getByText("2 views")).toBeInTheDocument();
    expect(screen.getByText("1 view")).toBeInTheDocument();

    const search = screen.getByPlaceholderText("Search logged-in users");
    fireEvent.change(search, { target: { value: "rahul" } });
    expect(screen.queryByText("Asha Verma")).not.toBeInTheDocument();
    expect(screen.getByText("Rahul Nair")).toBeInTheDocument();

    fireEvent.change(search, { target: { value: "nobody" } });
    expect(screen.getByText("No logged-in users match your search.")).toBeInTheDocument();
    expect(screen.queryByText("Rahul Nair")).not.toBeInTheDocument();

    fireEvent.change(search, { target: { value: "" } });
    expect(screen.getByText("Asha Verma")).toBeInTheDocument();
  });

  it("shows the API failure with a retry and never falls back to demo numbers", async () => {
    await prepareToken();
    let fail = true;
    fetchMock.mockImplementation(async (input) => {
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
      return analyticsRoutes({})(input);
    });

    await renderPage();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Website analytics couldn't be loaded");
    expect(alert).toHaveTextContent("Firestore is unavailable.");
    // The old hard-coded demo dashboard is gone: no sample metrics or copy.
    expect(screen.queryByText("1,188")).not.toBeInTheDocument();
    expect(screen.queryByText("Total visits")).not.toBeInTheDocument();
    expect(screen.queryByText("Daily activity")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));

    expect(await screen.findByText("Total visits")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  it("shows a tracking-not-started empty state until the first visitor event arrives", async () => {
    await prepareToken();
    fetchMock.mockImplementation(
      analyticsRoutes({
        summary: emptySummary,
        daily: emptyDaily,
        users: { range: RANGE, total: 0, users: [] },
        popular: { range: RANGE, destinations: [], packages: [] },
      }),
    );

    await renderPage();

    expect(await screen.findByText("Tracking has not started yet")).toBeInTheDocument();
    expect(screen.getByText(/No visitor events have been recorded/)).toBeInTheDocument();
    expect(screen.queryByText("Total visits")).not.toBeInTheDocument();
    expect(screen.queryByText("Daily activity")).not.toBeInTheDocument();
    expect(screen.queryByText("1,188")).not.toBeInTheDocument();
  });

  it("maps daily buckets to chart points and validates custom ranges like the backend", async () => {
    const { lastDaysRange, toDailyChartPoints, validateAnalyticsRange } =
      await import("@/lib/crm/analytics");

    expect(toDailyChartPoints(apiDaily.days)).toEqual([
      { date: "2026-06-01", label: "Jun 1", visitors: 1, pageViews: 2 },
      { date: "2026-06-02", label: "Jun 2", visitors: 3, pageViews: 4 },
    ]);
    expect(toDailyChartPoints([])).toEqual([]);

    expect(lastDaysRange(7, new Date("2026-06-07T23:30:00.000Z"))).toEqual({
      from: "2026-06-01",
      to: "2026-06-07",
    });

    expect(validateAnalyticsRange("2026-06-01", "2026-06-07")).toBeNull();
    expect(validateAnalyticsRange("2024-01-01", "2024-12-31")).toBeNull();
    expect(validateAnalyticsRange("", "2026-06-07")).toBe(
      "Choose both a start date and an end date.",
    );
    expect(validateAnalyticsRange("2026-02-30", "2026-03-01")).toBe(
      "Enter both dates as calendar days.",
    );
    expect(validateAnalyticsRange("2026-06-07", "2026-06-01")).toBe(
      "The end date must be on or after the start date.",
    );
    expect(validateAnalyticsRange("2024-01-01", "2025-01-01")).toBe(
      "Date ranges can cover at most 366 days.",
    );
  });
});

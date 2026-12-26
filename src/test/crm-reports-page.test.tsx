import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Pretend the CRM has Firebase configured so the Reports page talks to the API.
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

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const ok = (data: unknown) => jsonResponse({ success: true, data });

/** API fixture with figures that differ from the local demo seed. */
const JUNE_REPORT = {
  range: { from: "2026-06-01", to: "2026-06-30" },
  interval: "day" as const,
  summary: { totalSales: 123456, paymentsReceived: 45000, confirmedClients: 3, newEnquiries: 4 },
  trend: [
    { bucket: "2026-06-01", sales: 123456, collections: 0 },
    { bucket: "2026-06-02", sales: 0, collections: 45000 },
  ],
  undated: { sales: 0, payments: 0, confirmedClients: 0, enquiries: 0 },
};

/** Answers GET /crm/reports, echoing the requested range unless `build` overrides it. */
function reportRoutes(
  build: (report: typeof JUNE_REPORT, url: URL) => unknown = (report) => report,
) {
  return async (input: RequestInfo | URL): Promise<Response> => {
    const url = new URL(String(input));
    if (url.pathname !== "/api/crm/reports") throw new Error(`Unexpected request ${url}`);
    const from = url.searchParams.get("from") ?? JUNE_REPORT.range.from;
    const to = url.searchParams.get("to") ?? JUNE_REPORT.range.to;
    return ok(build({ ...JUNE_REPORT, range: { from, to } }, url));
  };
}

describe("ReportsPage (API mode)", () => {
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
    vi.restoreAllMocks();
  });

  async function prepareToken(): Promise<void> {
    const { setTokenProvider } = await import("@/lib/crm/api-client");
    setTokenProvider(async () => "id-token");
  }

  async function renderPage() {
    const { ReportsPage } = await import("@/components/crm/reports");
    render(<ReportsPage />);
  }

  const metric = (label: string) =>
    screen.getByText(label, { selector: "p" }).nextElementSibling?.textContent;

  it("shows loading, then the live summary cards and chart for the default range", async () => {
    await prepareToken();
    fetchMock.mockImplementation(reportRoutes());
    const { reportPresetRange } = await import("@/lib/crm/reports");
    const { formatDateRange } = await import("@/lib/crm/format");

    await renderPage();

    expect(screen.getByRole("status")).toHaveTextContent("Loading report…");

    expect(await screen.findByText("Total sales")).toBeInTheDocument();
    expect(metric("Total sales")).toBe("₹1,23,456");
    expect(metric("Payments received")).toBe("₹45,000");
    expect(metric("Confirmed clients")).toBe("3");
    expect(metric("New enquiries")).toBe("4");
    expect(screen.getByText("Sales and collection trend")).toBeInTheDocument();

    const expected = reportPresetRange("This Month");
    expect(
      screen.getByText(
        `Reporting window: ${formatDateRange(expected.from, expected.to)} (UTC) · daily buckets`,
      ),
    ).toBeInTheDocument();

    const query = `?from=${expected.from}&to=${expected.to}`;
    const urls = fetchMock.mock.calls.map(([input]) => String(input));
    expect(urls).toHaveLength(1);
    expect(urls[0]?.endsWith(`/crm/reports${query}`)).toBe(true);
    // The local demo sales figure never appears in API mode.
    expect(screen.queryByText("₹2,85,000")).not.toBeInTheDocument();
  });

  it("requests the API report for the preset range when the preset changes", async () => {
    await prepareToken();
    fetchMock.mockImplementation(reportRoutes());
    const { reportPresetRange } = await import("@/lib/crm/reports");
    const { formatDateRange } = await import("@/lib/crm/format");

    await renderPage();
    expect(await screen.findByText("Total sales")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Last Month" }));

    const lastMonth = reportPresetRange("Last Month");
    await waitFor(() => {
      const urls = fetchMock.mock.calls.map(([input]) => String(input));
      expect(
        urls.some((url) => url.endsWith(`/crm/reports?from=${lastMonth.from}&to=${lastMonth.to}`)),
      ).toBe(true);
    });
    expect(
      await screen.findByText(
        `Reporting window: ${formatDateRange(lastMonth.from, lastMonth.to)} (UTC) · daily buckets`,
      ),
    ).toBeInTheDocument();
  });

  it("applies a custom date range and rejects invalid custom ranges", async () => {
    await prepareToken();
    fetchMock.mockImplementation(reportRoutes());
    const { reportPresetRange } = await import("@/lib/crm/reports");

    await renderPage();
    expect(await screen.findByText("Total sales")).toBeInTheDocument();

    const thisMonth = reportPresetRange("This Month");
    fireEvent.click(screen.getByRole("button", { name: "Custom" }));
    const start = screen.getByLabelText("Start date");
    const end = screen.getByLabelText("End date");
    expect(start).toHaveValue(thisMonth.from);
    expect(end).toHaveValue(thisMonth.to);

    fireEvent.change(start, { target: { value: "2026-06-01" } });
    fireEvent.change(end, { target: { value: "2026-06-30" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));

    await waitFor(() => {
      const urls = fetchMock.mock.calls.map(([input]) => String(input));
      expect(urls.some((url) => url.endsWith("/crm/reports?from=2026-06-01&to=2026-06-30"))).toBe(
        true,
      );
    });
    expect(
      await screen.findByText("Reporting window: 1 Jun 2026 – 30 Jun 2026 (UTC) · daily buckets"),
    ).toBeInTheDocument();

    // Reversed window: explained client-side and no extra request is sent.
    const callsAfterApply = fetchMock.mock.calls.length;
    fireEvent.change(start, { target: { value: "2026-06-30" } });
    fireEvent.change(end, { target: { value: "2026-06-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The end date must be on or after the start date.",
    );
    expect(fetchMock.mock.calls).toHaveLength(callsAfterApply);

    fireEvent.change(start, { target: { value: "2024-01-01" } });
    fireEvent.change(end, { target: { value: "2025-01-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Date ranges can cover at most 366 days.",
    );

    fireEvent.change(start, { target: { value: "2026-06-01" } });
    fireEvent.change(end, { target: { value: "2026-06-30" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  it("shows the API failure with retry, keeps the range and never falls back to demo numbers", async () => {
    await prepareToken();
    let fail = true;
    fetchMock.mockImplementation(async (input) => {
      const url = new URL(String(input));
      if (url.pathname !== "/api/crm/reports") throw new Error(`Unexpected request ${url}`);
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
      const from = url.searchParams.get("from") ?? JUNE_REPORT.range.from;
      const to = url.searchParams.get("to") ?? JUNE_REPORT.range.to;
      return ok({ ...JUNE_REPORT, range: { from, to } });
    });

    await renderPage();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Report couldn't be loaded");
    expect(alert).toHaveTextContent("Firestore is unavailable.");
    // Nothing from the demo store is shown while the API report failed.
    expect(screen.queryByText("Total sales")).not.toBeInTheDocument();
    expect(screen.queryByText("₹2,85,000")).not.toBeInTheDocument();
    expect(screen.queryByText("Sales and collection trend")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Print" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Export CSV" })).toBeDisabled();

    const failedUrl = String(fetchMock.mock.calls[0]?.[0]);
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));

    expect(await screen.findByText("Total sales")).toBeInTheDocument();
    expect(metric("Total sales")).toBe("₹1,23,456");
    expect(metric("Payments received")).toBe("₹45,000");
    expect(String(fetchMock.mock.calls[1]?.[0])).toBe(failedUrl);
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Print" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Export CSV" })).toBeEnabled();
  });

  it("shows an empty state when the API reports no activity for the range", async () => {
    await prepareToken();
    fetchMock.mockImplementation(
      reportRoutes((report) => ({
        ...report,
        summary: { totalSales: 0, paymentsReceived: 0, confirmedClients: 0, newEnquiries: 0 },
        trend: report.trend.map((point) => ({ ...point, sales: 0, collections: 0 })),
      })),
    );

    await renderPage();

    expect(await screen.findByText("No report data for this range")).toBeInTheDocument();
    expect(screen.queryByText("Sales and collection trend")).not.toBeInTheDocument();
    expect(screen.queryByText("Total sales")).not.toBeInTheDocument();
    expect(screen.queryByText("₹2,85,000")).not.toBeInTheDocument();
  });

  it("maps trend buckets and builds an escaped CSV for the displayed report", async () => {
    const {
      buildReportCsv,
      escapeCsvCell,
      isReportEmpty,
      reportBucketLabel,
      reportCsvFilename,
      reportPresetRange,
      toReportChartPoints,
      undatedRecordCount,
      validateReportRange,
    } = await import("@/lib/crm/reports");

    expect(toReportChartPoints(JUNE_REPORT.trend, "day")).toEqual([
      { bucket: "2026-06-01", label: "Jun 1", sales: 123456, collections: 0 },
      { bucket: "2026-06-02", label: "Jun 2", sales: 0, collections: 45000 },
    ]);
    expect(
      toReportChartPoints([{ bucket: "2026-06", sales: 10, collections: 5 }], "month"),
    ).toEqual([{ bucket: "2026-06", label: "Jun 2026", sales: 10, collections: 5 }]);
    expect(reportBucketLabel("2026-06", "day")).toBe("2026-06");
    expect(toReportChartPoints([], "day")).toEqual([]);

    expect(escapeCsvCell("Total sales")).toBe("Total sales");
    expect(escapeCsvCell(123456)).toBe("123456");
    expect(escapeCsvCell('Kashmir, "Premium" deal')).toBe('"Kashmir, ""Premium"" deal"');
    expect(escapeCsvCell("line 1\nline 2")).toBe('"line 1\nline 2"');
    expect(escapeCsvCell(" padded ")).toBe('" padded "');

    const csv = buildReportCsv(JUNE_REPORT);
    expect(csv.split("\r\n")).toEqual([
      "Metric,Value",
      "Report date range,2026-06-01 to 2026-06-30",
      "Total sales,123456",
      "Payments received,45000",
      "Confirmed clients,3",
      "New enquiries,4",
      "Trend interval,Daily",
      "",
      "Bucket,Sales,Collections",
      "2026-06-01,123456,0",
      "2026-06-02,0,45000",
    ]);
    expect(reportCsvFilename(JUNE_REPORT.range)).toBe(
      "dream-planet-report-2026-06-01-to-2026-06-30.csv",
    );
    expect(isReportEmpty(JUNE_REPORT)).toBe(false);
    expect(
      isReportEmpty({
        summary: { totalSales: 0, paymentsReceived: 0, confirmedClients: 0, newEnquiries: 0 },
        trend: [{ bucket: "2026-06-01", sales: 0, collections: 0 }],
      }),
    ).toBe(true);
    expect(undatedRecordCount({ sales: 1, payments: 0, confirmedClients: 2, enquiries: 0 })).toBe(
      3,
    );

    // Presets on a fixed Monday (15 Jun 2026, UTC) and across the new year.
    const monday = new Date("2026-06-15T10:00:00.000Z");
    expect(reportPresetRange("Today", monday)).toEqual({ from: "2026-06-15", to: "2026-06-15" });
    expect(reportPresetRange("Yesterday", monday)).toEqual({
      from: "2026-06-14",
      to: "2026-06-14",
    });
    expect(reportPresetRange("This Week", monday)).toEqual({
      from: "2026-06-14",
      to: "2026-06-20",
    });
    expect(reportPresetRange("This Month", monday)).toEqual({
      from: "2026-06-01",
      to: "2026-06-30",
    });
    expect(reportPresetRange("Last Month", monday)).toEqual({
      from: "2026-05-01",
      to: "2026-05-31",
    });
    expect(reportPresetRange("This Year", monday)).toEqual({
      from: "2026-01-01",
      to: "2026-12-31",
    });
    const newYear = new Date("2026-01-01T00:00:00.000Z");
    expect(reportPresetRange("Yesterday", newYear)).toEqual({
      from: "2025-12-31",
      to: "2025-12-31",
    });
    expect(reportPresetRange("Last Month", newYear)).toEqual({
      from: "2025-12-01",
      to: "2025-12-31",
    });

    expect(validateReportRange("2026-06-01", "2026-06-30")).toBeNull();
    expect(validateReportRange("2024-01-01", "2024-12-31")).toBeNull();
    expect(validateReportRange("", "2026-06-30")).toBe("Choose both a start date and an end date.");
    expect(validateReportRange("2026-02-30", "2026-03-01")).toBe(
      "Enter both dates as calendar days.",
    );
    expect(validateReportRange("2026-06-30", "2026-06-01")).toBe(
      "The end date must be on or after the start date.",
    );
    expect(validateReportRange("2024-01-01", "2025-01-01")).toBe(
      "Date ranges can cover at most 366 days.",
    );
  });

  it("downloads a BOM-prefixed CSV of the displayed report with a range filename", async () => {
    await prepareToken();
    fetchMock.mockImplementation(reportRoutes());
    const { reportPresetRange } = await import("@/lib/crm/reports");
    const expected = reportPresetRange("This Month");

    const createObjectURL = vi.fn((_blob: Blob) => "blob:report");
    const revokeObjectURL = vi.fn((_url: string) => {});
    Object.defineProperty(URL, "createObjectURL", {
      value: createObjectURL,
      writable: true,
      configurable: true,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      value: revokeObjectURL,
      writable: true,
      configurable: true,
    });
    const downloads: string[] = [];
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloads.push(this.download);
    });

    await renderPage();
    expect(await screen.findByText("Total sales")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /export csv/i }));

    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(downloads).toEqual([`dream-planet-report-${expected.from}-to-${expected.to}.csv`]);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:report");

    const blob = createObjectURL.mock.calls[0]?.[0];
    expect(blob).toBeInstanceOf(Blob);
    // The raw bytes start with the UTF-8 BOM so Excel reads the CSV as UTF-8.
    const bytes = await new Promise<Uint8Array>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(blob as Blob);
    });
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    const text = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(blob as Blob);
    });
    expect(text).toContain(`Report date range,${expected.from} to ${expected.to}`);
    expect(text).toContain("Total sales,123456");
    expect(text).toContain("Payments received,45000");
    expect(text).toContain("Confirmed clients,3");
    expect(text).toContain("New enquiries,4");
    expect(text).toContain("2026-06-01,123456,0");
    expect(text).toContain("2026-06-02,0,45000");
    // No demo figures in an API-mode CSV.
    expect(text).not.toContain("285000");
  });

  it("prints the selected date range through an A4 print portal", async () => {
    await prepareToken();
    fetchMock.mockImplementation(reportRoutes());
    const printMock = vi.fn();
    Object.defineProperty(window, "print", {
      value: printMock,
      writable: true,
      configurable: true,
    });

    await renderPage();
    expect(await screen.findByText("Total sales")).toBeInTheDocument();

    // Pick a custom range first so the printout must reflect that exact window.
    fireEvent.click(screen.getByRole("button", { name: "Custom" }));
    fireEvent.change(screen.getByLabelText("Start date"), { target: { value: "2026-06-01" } });
    fireEvent.change(screen.getByLabelText("End date"), { target: { value: "2026-06-30" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(
      await screen.findByText("Reporting window: 1 Jun 2026 – 30 Jun 2026 (UTC) · daily buckets"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Print" }));

    const dialog = await screen.findByRole("dialog", {
      name: "Print preview for the sales report",
    });
    expect(dialog.classList.contains("crm-print-layer")).toBe(true);
    expect(within(dialog).getByText("Sales & Collections Report")).toBeInTheDocument();
    expect(within(dialog).getByText("Custom · 1 Jun 2026 – 30 Jun 2026 (UTC)")).toBeInTheDocument();
    expect(within(dialog).getByText("2026-06-01 to 2026-06-30")).toBeInTheDocument();
    expect(within(dialog).getByText("Generated")).toBeInTheDocument();
    expect(within(dialog).getAllByText("Total sales").length).toBeGreaterThan(0);
    expect(within(dialog).getAllByText("₹1,23,456").length).toBeGreaterThan(0);
    expect(within(dialog).getAllByText("₹45,000").length).toBeGreaterThan(0);
    expect(within(dialog).getByText("Sales and collection trend (daily)")).toBeInTheDocument();
    expect(within(dialog).getByText("2026-06-01")).toBeInTheDocument();
    expect(within(dialog).getByText("2026-06-02")).toBeInTheDocument();
    // The CRM page itself is not sent straight to the printer.
    expect(printMock).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Print" }));
    expect(printMock).toHaveBeenCalledTimes(1);

    fireEvent.click(within(dialog).getByRole("button", { name: "Close print preview" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

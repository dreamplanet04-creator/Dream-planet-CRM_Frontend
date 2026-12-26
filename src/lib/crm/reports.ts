/**
 * Reports: API response types, UTC date-range presets, trend chart mapping,
 * CSV export and the data hook behind the CRM Reports page.
 *
 * The CRM reads one aggregated report from `GET /crm/reports?from=...&to=...`.
 * Every figure and bucket is calculated server-side from the Sales, Payments,
 * Confirmed Clients and Enquiries collections. In API mode there is no demo
 * data and no fallback when a request fails; outside API mode the page keeps
 * its local demonstration report.
 */

import { useEffect, useState } from "react";
import { apiGet, errorMessage } from "./api-client";
import type { Db } from "./types";

// ---------------------------------------------------------------------------
// Backend response shapes (mirrors backend/src/modules/reports/reports.schemas.ts)
// ---------------------------------------------------------------------------

/** Inclusive UTC calendar-day window (`YYYY-MM-DD`). */
export interface ApiReportRange {
  from: string;
  to: string;
}

/** Daily buckets up to 31 days; monthly buckets for longer ranges. */
export type ApiReportInterval = "day" | "month";

export interface ApiReportSummary {
  /** Sum of `sales.saleAmount` in the range — never advances or balances. */
  totalSales: number;
  /** Sum of `payments.amount` receipts in the range — never advances or balances. */
  paymentsReceived: number;
  confirmedClients: number;
  newEnquiries: number;
}

export interface ApiReportTrendPoint {
  /** `YYYY-MM-DD` for daily buckets, `YYYY-MM` for monthly buckets. */
  bucket: string;
  sales: number;
  collections: number;
}

/** Legacy records with no usable date field; excluded from the figures. */
export interface ApiUndatedCounts {
  sales: number;
  payments: number;
  confirmedClients: number;
  enquiries: number;
}

export interface ApiSalesReport {
  range: ApiReportRange;
  interval: ApiReportInterval;
  summary: ApiReportSummary;
  trend: ApiReportTrendPoint[];
  undated: ApiUndatedCounts;
}

// ---------------------------------------------------------------------------
// Date ranges
// ---------------------------------------------------------------------------

/** Longest window the backend accepts, in inclusive UTC days. */
export const MAX_REPORT_RANGE_DAYS = 366;

/** Ranges longer than this switch from daily buckets to monthly buckets. */
export const DAILY_BUCKET_MAX_DAYS = 31;

const DAY_MS = 86_400_000;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export type ReportPreset =
  "Today" | "Yesterday" | "This Week" | "This Month" | "Last Month" | "This Year" | "Custom";

/** Preset buttons shown above the report, in the same order as the old page. */
export const REPORT_PRESETS: readonly ReportPreset[] = [
  "Today",
  "Yesterday",
  "This Week",
  "This Month",
  "Last Month",
  "This Year",
  "Custom",
];

/** True when `value` is a real calendar day in `YYYY-MM-DD` form. */
export function isValidReportDay(value: string): boolean {
  if (!DAY_PATTERN.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** Inclusive number of UTC days between two valid days (`from`..`to`). */
export function reportDaySpan(from: string, to: string): number {
  const span = (Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`)) / DAY_MS;
  return Math.round(span) + 1;
}

/**
 * Client-side check for a custom range, mirroring the backend's query rules so
 * an invalid window is explained before a doomed request is sent.
 */
export function validateReportRange(from: string, to: string): string | null {
  if (!from || !to) return "Choose both a start date and an end date.";
  if (!isValidReportDay(from) || !isValidReportDay(to)) {
    return "Enter both dates as calendar days.";
  }
  if (from > to) return "The end date must be on or after the start date.";
  if (reportDaySpan(from, to) > MAX_REPORT_RANGE_DAYS) {
    return `Date ranges can cover at most ${MAX_REPORT_RANGE_DAYS} days.`;
  }
  return null;
}

function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * UTC day window for a preset, matching the boundaries the backend uses:
 * calendar weeks run Sunday–Saturday, months and years span their full
 * calendar days, and "Today" is the current UTC day.
 */
export function reportPresetRange(
  preset: Exclude<ReportPreset, "Custom">,
  now: Date = new Date(),
): ApiReportRange {
  const today = utcDay(now);
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const dayOfMonth = now.getUTCDate();

  switch (preset) {
    case "Today":
      return { from: today, to: today };
    case "Yesterday": {
      const yesterday = utcDay(new Date(Date.UTC(year, month, dayOfMonth - 1)));
      return { from: yesterday, to: yesterday };
    }
    case "This Week": {
      const weekday = now.getUTCDay();
      const start = new Date(Date.UTC(year, month, dayOfMonth - weekday));
      const end = new Date(Date.UTC(year, month, dayOfMonth - weekday + 6));
      return { from: utcDay(start), to: utcDay(end) };
    }
    case "This Month": {
      const start = new Date(Date.UTC(year, month, 1));
      const end = new Date(Date.UTC(year, month + 1, 0));
      return { from: utcDay(start), to: utcDay(end) };
    }
    case "Last Month": {
      const start = new Date(Date.UTC(year, month - 1, 1));
      const end = new Date(Date.UTC(year, month, 0));
      return { from: utcDay(start), to: utcDay(end) };
    }
    case "This Year":
      return { from: `${year}-01-01`, to: `${year}-12-31` };
    default:
      return { from: today, to: today };
  }
}

// ---------------------------------------------------------------------------
// Presentation helpers
// ---------------------------------------------------------------------------

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** `"2026-06-01"` -> `"Jun 1"`; `"2026-06"` -> `"Jun 2026"`. */
export function reportBucketLabel(bucket: string, interval: ApiReportInterval): string {
  const [year, month, day] = bucket.split("-");
  const monthLabel = MONTHS[Number(month) - 1];
  if (!year || !monthLabel) return bucket;
  if (interval === "month") return `${monthLabel} ${year}`;
  const dayNumber = Number(day);
  return Number.isFinite(dayNumber) && dayNumber >= 1 ? `${monthLabel} ${dayNumber}` : bucket;
}

export interface ReportChartPoint {
  bucket: string;
  label: string;
  sales: number;
  collections: number;
}

/** Reshapes the API's trend buckets into rows the chart and print table use as-is. */
export function toReportChartPoints(
  trend: readonly ApiReportTrendPoint[],
  interval: ApiReportInterval,
): ReportChartPoint[] {
  return trend.map((point) => ({
    bucket: point.bucket,
    label: reportBucketLabel(point.bucket, interval),
    sales: point.sales,
    collections: point.collections,
  }));
}

/** True when the selected range has no sales, receipts, clients or enquiries. */
export function isReportEmpty(report: {
  summary: ApiReportSummary;
  trend: readonly ApiReportTrendPoint[];
}): boolean {
  const { totalSales, paymentsReceived, confirmedClients, newEnquiries } = report.summary;
  return (
    totalSales === 0 &&
    paymentsReceived === 0 &&
    confirmedClients === 0 &&
    newEnquiries === 0 &&
    report.trend.every((point) => point.sales === 0 && point.collections === 0)
  );
}

/** Total legacy records the backend could not place on a date. */
export function undatedRecordCount(undated: ApiUndatedCounts): number {
  return undated.sales + undated.payments + undated.confirmedClients + undated.enquiries;
}

// ---------------------------------------------------------------------------
// CSV export
// ---------------------------------------------------------------------------

/**
 * Escapes one CSV cell (RFC 4180): text containing a comma, quote or newline is
 * wrapped in quotes with inner quotes doubled. Numbers stay unquoted so
 * spreadsheets read them as amounts.
 */
export function escapeCsvCell(value: string | number): string {
  if (typeof value === "number") return String(value);
  if (/[",\r\n]/.test(value) || value.trim() !== value) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

function csvRow(cells: readonly (string | number)[]): string {
  return cells.map((cell) => escapeCsvCell(cell)).join(",");
}

/**
 * CSV for the report on screen: the selected range, all four summary figures
 * and the full trend. Built from the displayed report only, so API mode never
 * exports demo numbers.
 */
export function buildReportCsv(report: ApiSalesReport): string {
  const rows = [
    csvRow(["Metric", "Value"]),
    csvRow(["Report date range", `${report.range.from} to ${report.range.to}`]),
    csvRow(["Total sales", report.summary.totalSales]),
    csvRow(["Payments received", report.summary.paymentsReceived]),
    csvRow(["Confirmed clients", report.summary.confirmedClients]),
    csvRow(["New enquiries", report.summary.newEnquiries]),
    csvRow(["Trend interval", report.interval === "month" ? "Monthly" : "Daily"]),
    "",
    csvRow(["Bucket", "Sales", "Collections"]),
    ...report.trend.map((point) => csvRow([point.bucket, point.sales, point.collections])),
  ];
  return rows.join("\r\n");
}

/** `dream-planet-report-2026-06-01-to-2026-06-30.csv` */
export function reportCsvFilename(range: ApiReportRange): string {
  return `dream-planet-report-${range.from}-to-${range.to}.csv`;
}

/**
 * Downloads the report as a UTF-8 CSV. The BOM keeps the ₹ symbol and any other
 * non-ASCII text intact when Excel opens the file.
 */
export function downloadReportCsv(report: ApiSalesReport): string {
  const filename = reportCsvFilename(report.range);
  const blob = new Blob([`\uFEFF${buildReportCsv(report)}`], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
  return filename;
}

// ---------------------------------------------------------------------------
// Demo report (local demonstration mode only)
// ---------------------------------------------------------------------------

/**
 * Local report for demo mode when Firebase isn't configured. It mirrors the
 * previous Reports page: demo sales, payments and enquiries are filtered by the
 * selected UTC range, confirmed clients keep their demo-wide count, and the
 * trend is bucketed by month from demo sale and payment dates. API mode never
 * calls this function.
 */
export function buildDemoSalesReport(db: Db, range: ApiReportRange): ApiSalesReport {
  const inRange = (value: string) => {
    const day = value.slice(0, 10);
    return day.length === 10 && day >= range.from && day <= range.to;
  };
  const sales = (db.sales ?? []).filter((sale) => inRange(sale.saleDate));
  const payments = (db.payments ?? []).filter((payment) => inRange(payment.paymentDate));
  const enquiries = (db.enquiries ?? []).filter((enquiry) => inRange(enquiry.submittedAt));

  const buckets = new Map<string, ApiReportTrendPoint>();
  const pointOf = (month: string): ApiReportTrendPoint => {
    const existing = buckets.get(month);
    if (existing) return existing;
    const created: ApiReportTrendPoint = { bucket: month, sales: 0, collections: 0 };
    buckets.set(month, created);
    return created;
  };
  for (const sale of sales) {
    const month = sale.saleDate.slice(0, 7);
    if (month.length === 7) pointOf(month).sales += sale.saleAmount;
  }
  for (const payment of payments) {
    const month = payment.paymentDate.slice(0, 7);
    if (month.length === 7) pointOf(month).collections += payment.amountPaid;
  }

  return {
    range,
    interval: "month",
    summary: {
      totalSales: sales.reduce((total, sale) => total + sale.saleAmount, 0),
      paymentsReceived: payments.reduce((total, payment) => total + payment.amountPaid, 0),
      confirmedClients: (db.confirmedClients ?? []).length,
      newEnquiries: enquiries.filter((enquiry) => enquiry.status === "New").length,
    },
    trend: [...buckets.values()].sort((a, b) => a.bucket.localeCompare(b.bucket)),
    undated: { sales: 0, payments: 0, confirmedClients: 0, enquiries: 0 },
  };
}

// ---------------------------------------------------------------------------
// Data hook
// ---------------------------------------------------------------------------

type ReportState =
  | { status: "idle"; data: null; error: null }
  | { status: "loading"; data: null; error: null }
  | { status: "ready"; data: ApiSalesReport; error: null }
  | { status: "error"; data: null; error: string };

export interface SalesReportResult {
  loading: boolean;
  error: string | null;
  data: ApiSalesReport | null;
  reload: () => void;
}

/**
 * Loads the aggregated report for one UTC day range. Passing `null` (demo mode)
 * skips the request entirely. Changing the range or calling `reload` ignores any
 * in-flight response, so stale data from an earlier range can never overwrite a
 * newer one, and a failed request never falls back to demo figures.
 */
export function useSalesReport(range: ApiReportRange | null): SalesReportResult {
  const from = range?.from ?? "";
  const to = range?.to ?? "";
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<ReportState>({ status: "idle", data: null, error: null });

  useEffect(() => {
    if (!from || !to) {
      setState({ status: "idle", data: null, error: null });
      return;
    }
    let active = true;
    setState({ status: "loading", data: null, error: null });
    const query = new URLSearchParams({ from, to }).toString();

    apiGet<ApiSalesReport>(`/crm/reports?${query}`)
      .then((data) => {
        if (!active) return;
        setState({ status: "ready", data, error: null });
      })
      .catch((error: unknown) => {
        if (!active) return;
        setState({ status: "error", data: null, error: errorMessage(error) });
      });

    return () => {
      active = false;
    };
  }, [from, to, attempt]);

  return {
    loading: state.status === "loading",
    error: state.error,
    data: state.data,
    reload: () => setAttempt((value) => value + 1),
  };
}

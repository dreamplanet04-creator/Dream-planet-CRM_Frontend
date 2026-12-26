/**
 * Website visitor analytics: API response types, date-range helpers and the
 * data hook behind the CRM's Website Visitors page.
 *
 * The public website reports visitor events to `POST /api/analytics/events`;
 * the CRM reads the aggregated reports from `/crm/analytics/*` (summary, daily,
 * users, popular). Every number on the page comes from those endpoints — there
 * is no demo analytics seed and no local fallback when a request fails.
 */

import { useEffect, useState } from "react";
import { apiGet, errorMessage } from "./api-client";

// ---------------------------------------------------------------------------
// Backend response shapes (mirrors backend/src/modules/analytics/analytics.schemas.ts)
// ---------------------------------------------------------------------------

/** Inclusive UTC calendar-day window (`YYYY-MM-DD`). */
export interface ApiAnalyticsRange {
  from: string;
  to: string;
}

export interface ApiVisitorTotals {
  /** Visitor-per-UTC-day pairs in the window. */
  visits: number;
  uniqueVisitors: number;
  pageViews: number;
  loggedInUsers: number;
  newVisitors: number;
  returningVisitors: number;
}

export interface ApiAnalyticsSummary {
  range: ApiAnalyticsRange;
  /** False until the public website has reported its very first event. */
  trackingStarted: boolean;
  totals: ApiVisitorTotals;
}

export interface ApiDailyActivityPoint {
  date: string;
  visitors: number;
  pageViews: number;
}

export interface ApiDailyActivity {
  range: ApiAnalyticsRange;
  days: ApiDailyActivityPoint[];
}

export type ApiLoggedInUserStatus = "New" | "Returning";

export interface ApiLoggedInUser {
  id: string;
  name: string;
  email: string;
  status: ApiLoggedInUserStatus;
  pageViews: number;
  firstSeenAt: string;
  lastSeenAt: string;
}

export interface ApiLoggedInUsersReport {
  range: ApiAnalyticsRange;
  /** Total active users before the server-side `limit` is applied. */
  total: number;
  users: ApiLoggedInUser[];
}

export interface ApiPopularDestination {
  slug: string;
  name: string;
  views: number;
}

export interface ApiPopularPackage {
  slug: string;
  title: string;
  views: number;
}

export interface ApiPopularContent {
  range: ApiAnalyticsRange;
  destinations: ApiPopularDestination[];
  packages: ApiPopularPackage[];
}

/** Everything the Website Visitors page needs for one reporting window. */
export interface WebsiteAnalytics {
  summary: ApiAnalyticsSummary;
  daily: ApiDailyActivity;
  users: ApiLoggedInUsersReport;
  popular: ApiPopularContent;
}

// ---------------------------------------------------------------------------
// Date ranges
// ---------------------------------------------------------------------------

/** Longest window the backend accepts, in inclusive UTC days. */
export const MAX_ANALYTICS_RANGE_DAYS = 366;

const DAY_MS = 86_400_000;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** True when `value` is a real calendar day in `YYYY-MM-DD` form. */
export function isValidAnalyticsDay(value: string): boolean {
  if (!DAY_PATTERN.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/**
 * Inclusive UTC day range covering the last `days` days, ending today — the
 * same window the backend uses when no `from`/`to` is supplied.
 */
export function lastDaysRange(days: number, now: Date = new Date()): ApiAnalyticsRange {
  const to = now.toISOString().slice(0, 10);
  const start = new Date(`${to}T00:00:00.000Z`);
  start.setUTCDate(start.getUTCDate() - (Math.max(1, Math.trunc(days)) - 1));
  return { from: start.toISOString().slice(0, 10), to };
}

/** Inclusive day count between two valid days (`from`..`to`). */
export function analyticsDaySpan(from: string, to: string): number {
  const span = (Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`)) / DAY_MS;
  return Math.round(span) + 1;
}

/**
 * Client-side check for a custom range, mirroring the backend's query rules so
 * an invalid window is explained before a doomed request is sent.
 */
export function validateAnalyticsRange(from: string, to: string): string | null {
  if (!from || !to) return "Choose both a start date and an end date.";
  if (!isValidAnalyticsDay(from) || !isValidAnalyticsDay(to)) {
    return "Enter both dates as calendar days.";
  }
  if (from > to) return "The end date must be on or after the start date.";
  if (analyticsDaySpan(from, to) > MAX_ANALYTICS_RANGE_DAYS) {
    return `Date ranges can cover at most ${MAX_ANALYTICS_RANGE_DAYS} days.`;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Presentation helpers
// ---------------------------------------------------------------------------

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** `"2026-06-01"` -> `"Jun 1"` for compact chart axis labels. */
export function analyticsDayLabel(date: string): string {
  const [year, month, day] = date.split("-");
  const monthLabel = MONTHS[Number(month) - 1];
  const dayNumber = Number(day);
  if (!year || !monthLabel || !Number.isFinite(dayNumber) || dayNumber < 1) return date;
  return `${monthLabel} ${dayNumber}`;
}

export interface DailyChartPoint {
  date: string;
  label: string;
  visitors: number;
  pageViews: number;
}

/** Reshapes the API's daily buckets into rows the chart can plot as-is. */
export function toDailyChartPoints(days: readonly ApiDailyActivityPoint[]): DailyChartPoint[] {
  return days.map((day) => ({
    date: day.date,
    label: analyticsDayLabel(day.date),
    visitors: day.visitors,
    pageViews: day.pageViews,
  }));
}

/** Case-insensitive filter over a user's display name, email and id. */
export function filterLoggedInUsers(
  users: readonly ApiLoggedInUser[],
  query: string,
): ApiLoggedInUser[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...users];
  return users.filter((user) =>
    `${user.name} ${user.email} ${user.id}`.toLowerCase().includes(needle),
  );
}

// ---------------------------------------------------------------------------
// Data hook
// ---------------------------------------------------------------------------

function rangeQuery(range: ApiAnalyticsRange): string {
  const search = new URLSearchParams({ from: range.from, to: range.to }).toString();
  return `?${search}`;
}

type AnalyticsState =
  | { status: "loading"; data: null; error: null }
  | { status: "ready"; data: WebsiteAnalytics; error: null }
  | { status: "error"; data: null; error: string };

export interface WebsiteAnalyticsResult {
  loading: boolean;
  error: string | null;
  data: WebsiteAnalytics | null;
  reload: () => void;
}

/**
 * Loads the four CRM analytics reports for one date range in parallel. Passing
 * no range lets the backend apply its default (last seven UTC days). Changing
 * the range or calling `reload` ignores any in-flight response, so stale data
 * from an earlier range can never overwrite a newer one.
 */
export function useWebsiteAnalytics(range?: ApiAnalyticsRange): WebsiteAnalyticsResult {
  const from = range?.from ?? "";
  const to = range?.to ?? "";
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<AnalyticsState>({
    status: "loading",
    data: null,
    error: null,
  });

  useEffect(() => {
    let active = true;
    const query = from && to ? rangeQuery({ from, to }) : "";
    setState({ status: "loading", data: null, error: null });

    Promise.all([
      apiGet<ApiAnalyticsSummary>(`/crm/analytics/summary${query}`),
      apiGet<ApiDailyActivity>(`/crm/analytics/daily${query}`),
      apiGet<ApiLoggedInUsersReport>(`/crm/analytics/users${query}`),
      apiGet<ApiPopularContent>(`/crm/analytics/popular${query}`),
    ])
      .then(([summary, daily, users, popular]) => {
        if (!active) return;
        setState({
          status: "ready",
          data: { summary, daily, users, popular },
          error: null,
        });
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

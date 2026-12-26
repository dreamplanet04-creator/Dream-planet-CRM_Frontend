import { useMemo, useState } from "react";
import { Activity } from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from "recharts";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { CatalogErrorState, CatalogLoading } from "./catalog-status";
import { EmptyState, PageHeader, Panel, SearchInput, StatusBadge } from "./ui";
import {
  filterLoggedInUsers,
  lastDaysRange,
  toDailyChartPoints,
  useWebsiteAnalytics,
  validateAnalyticsRange,
  type ApiAnalyticsRange,
} from "@/lib/crm/analytics";
import { formatDate, formatDateRange } from "@/lib/crm/format";

type RangePreset = "7" | "30" | "custom";

const PRESET_LABELS: Record<RangePreset, string> = {
  "7": "Last 7 days",
  "30": "Last 30 days",
  custom: "Custom range",
};

const viewCountLabel = (views: number) => `${views} ${views === 1 ? "view" : "views"}`;

/**
 * Website Visitors & Users: visitor counts, daily activity, signed-in users and
 * popular destinations/packages reported by the public website. Every figure is
 * read from the Dream Planet API (`/crm/analytics/*`) for the selected UTC day
 * range; there is no demo data and no fallback to sample numbers.
 */
export function WebsiteVisitorsPage() {
  const [preset, setPreset] = useState<RangePreset>("7");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [appliedCustom, setAppliedCustom] = useState<ApiAnalyticsRange | null>(null);
  const [rangeError, setRangeError] = useState("");
  const [query, setQuery] = useState("");

  const range = useMemo<ApiAnalyticsRange>(() => {
    if (preset === "custom" && appliedCustom) return appliedCustom;
    return lastDaysRange(Number(preset === "custom" ? "7" : preset));
  }, [preset, appliedCustom]);

  const analytics = useWebsiteAnalytics(range);
  const data = analytics.data;

  const visibleUsers = useMemo(
    () => filterLoggedInUsers(data?.users.users ?? [], query),
    [data, query],
  );
  const chartPoints = useMemo(() => toDailyChartPoints(data?.daily.days ?? []), [data]);

  const selectPreset = (value: string) => {
    const next = value as RangePreset;
    setRangeError("");
    if (next === "custom") {
      // Prefill the pickers with the window already on screen so the report
      // keeps its range until the admin applies a new one.
      setCustomFrom(range.from);
      setCustomTo(range.to);
      setAppliedCustom(range);
    }
    setPreset(next);
  };

  const applyCustomRange = () => {
    const message = validateAnalyticsRange(customFrom, customTo);
    if (message) {
      setRangeError(message);
      return;
    }
    setRangeError("");
    setAppliedCustom({ from: customFrom, to: customTo });
  };

  const totals = data?.summary.totals;
  const cards = totals
    ? [
        { label: "Total visits", value: String(totals.visits) },
        { label: "Unique visitors", value: String(totals.uniqueVisitors) },
        { label: "Page views", value: String(totals.pageViews) },
        { label: "Logged-in users", value: String(totals.loggedInUsers) },
        {
          label: "New / returning",
          value: `${totals.newVisitors} / ${totals.returningVisitors}`,
        },
      ]
    : [];

  return (
    <div>
      <PageHeader
        title="Website Visitors & Users"
        description="Live visitor analytics reported by the public website. Visits are counted per visitor, per UTC day."
      />
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="analytics-range" className="text-xs font-semibold">
            Date range
          </Label>
          <Select value={preset} onValueChange={selectPreset}>
            <SelectTrigger id="analytics-range" className="w-44 bg-card">
              <SelectValue>{PRESET_LABELS[preset]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="7">{PRESET_LABELS["7"]}</SelectItem>
              <SelectItem value="30">{PRESET_LABELS["30"]}</SelectItem>
              <SelectItem value="custom">{PRESET_LABELS.custom}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {preset === "custom" ? (
          <>
            <div className="space-y-1">
              <Label htmlFor="analytics-from" className="text-xs font-semibold">
                From
              </Label>
              <Input
                id="analytics-from"
                type="date"
                value={customFrom}
                onChange={(event) => setCustomFrom(event.target.value)}
                className="w-44 bg-card"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="analytics-to" className="text-xs font-semibold">
                To
              </Label>
              <Input
                id="analytics-to"
                type="date"
                value={customTo}
                onChange={(event) => setCustomTo(event.target.value)}
                className="w-44 bg-card"
              />
            </div>
            <Button variant="outline" onClick={applyCustomRange}>
              Apply
            </Button>
          </>
        ) : null}
      </div>
      {rangeError ? (
        <p role="alert" className="mb-4 text-sm font-medium text-destructive">
          {rangeError}
        </p>
      ) : null}
      {analytics.loading ? (
        <div className="rounded-xl border border-border bg-card">
          <CatalogLoading label="website analytics" />
        </div>
      ) : analytics.error ? (
        <div className="rounded-xl border border-border bg-card">
          <CatalogErrorState
            title="Website analytics couldn't be loaded"
            message={analytics.error}
            onRetry={analytics.reload}
          />
        </div>
      ) : data && !data.summary.trackingStarted ? (
        <div className="rounded-xl border border-border bg-card">
          <EmptyState
            icon={<Activity className="size-5" />}
            title="Tracking has not started yet"
            description="No visitor events have been recorded. Once the public website reports its first page view, visits, page views and logged-in users will appear here."
          />
        </div>
      ) : data ? (
        <>
          <p className="mb-4 text-xs text-muted-foreground">
            Reporting window: {formatDateRange(data.summary.range.from, data.summary.range.to)}{" "}
            (UTC)
          </p>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            {cards.map((card) => (
              <Panel key={card.label}>
                <p className="text-xs text-muted-foreground">{card.label}</p>
                <p className="mt-2 text-2xl font-semibold tabular-nums">{card.value}</p>
              </Panel>
            ))}
          </div>
          <div className="mt-5">
            <Panel title="Daily activity" description="Unique visitors and page views per UTC day">
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartPoints}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" />
                    <YAxis allowDecimals={false} />
                    <ChartTooltip />
                    <Line
                      type="monotone"
                      dataKey="visitors"
                      name="Visitors"
                      stroke="#f97316"
                      strokeWidth={3}
                    />
                    <Line
                      type="monotone"
                      dataKey="pageViews"
                      name="Page views"
                      stroke="#64748b"
                      strokeWidth={2}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>
          <div className="mt-5 grid gap-5 xl:grid-cols-2">
            <Panel
              title="Logged-in users"
              description={
                data.users.total > data.users.users.length
                  ? `Signed-in users active in this window (showing ${data.users.users.length} of ${data.users.total})`
                  : "Signed-in users active in this window"
              }
            >
              <SearchInput value={query} onChange={setQuery} placeholder="Search logged-in users" />
              <div className="mt-4 overflow-x-auto">
                {visibleUsers.length > 0 ? (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>User</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Page views</TableHead>
                        <TableHead>Last seen</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {visibleUsers.map((user) => (
                        <TableRow key={user.id}>
                          <TableCell className="font-medium">
                            {user.name}
                            <p className="text-xs text-muted-foreground">{user.email || user.id}</p>
                          </TableCell>
                          <TableCell>
                            <StatusBadge tone={user.status === "New" ? "primary" : "success"}>
                              {user.status}
                            </StatusBadge>
                          </TableCell>
                          <TableCell className="tabular-nums">{user.pageViews}</TableCell>
                          <TableCell className="text-muted-foreground">
                            {formatDate(user.lastSeenAt, "d MMM yyyy, HH:mm")}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                ) : (
                  <p className="py-6 text-sm text-muted-foreground">
                    {data.users.users.length === 0
                      ? "No logged-in users were active in this window."
                      : "No logged-in users match your search."}
                  </p>
                )}
              </div>
            </Panel>
            <Panel
              title="Popular destinations & packages"
              description="Most viewed destinations and packages in this window"
            >
              <div className="grid gap-6 sm:grid-cols-2">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Destinations
                  </h3>
                  {data.popular.destinations.length === 0 ? (
                    <p className="mt-3 text-sm text-muted-foreground">
                      No destination views in this window.
                    </p>
                  ) : (
                    <ul className="mt-3 space-y-3">
                      {data.popular.destinations.map((destination) => (
                        <li
                          key={destination.slug}
                          className="flex items-center justify-between gap-3 text-sm"
                        >
                          <span>{destination.name || destination.slug}</span>
                          <span className="font-semibold tabular-nums">
                            {viewCountLabel(destination.views)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Packages
                  </h3>
                  {data.popular.packages.length === 0 ? (
                    <p className="mt-3 text-sm text-muted-foreground">
                      No package views in this window.
                    </p>
                  ) : (
                    <ul className="mt-3 space-y-3">
                      {data.popular.packages.map((item) => (
                        <li
                          key={item.slug}
                          className="flex items-center justify-between gap-3 text-sm"
                        >
                          <span>{item.title || item.slug}</span>
                          <span className="font-semibold tabular-nums">
                            {viewCountLabel(item.views)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </Panel>
          </div>
        </>
      ) : null}
    </div>
  );
}

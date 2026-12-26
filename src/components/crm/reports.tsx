import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { createPortal } from "react-dom";
import { BarChart3, Download, Printer, X } from "lucide-react";
import { toast } from "sonner";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from "recharts";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CatalogErrorState, CatalogLoading } from "./catalog-status";
import { EmptyState, Field, PageHeader, Panel } from "./ui";
import { isFirebaseAuthEnabled } from "@/lib/crm/auth";
import { formatDateRange, formatINR } from "@/lib/crm/format";
import {
  buildDemoSalesReport,
  downloadReportCsv,
  isReportEmpty,
  reportPresetRange,
  REPORT_PRESETS,
  toReportChartPoints,
  undatedRecordCount,
  useSalesReport,
  validateReportRange,
  type ApiReportRange,
  type ApiSalesReport,
  type ReportChartPoint,
  type ReportPreset,
} from "@/lib/crm/reports";
import { useDb } from "@/lib/crm/store";

interface SummaryCard {
  label: string;
  value: string;
  note: string;
}

/** The four headline figures. Sales amounts and actual receipts are separate sums. */
function summaryCards(report: ApiSalesReport): SummaryCard[] {
  return [
    {
      label: "Total sales",
      value: formatINR(report.summary.totalSales),
      note: "Recorded sale amounts in range",
    },
    {
      label: "Payments received",
      value: formatINR(report.summary.paymentsReceived),
      note: "Actual payment receipts in range",
    },
    {
      label: "Confirmed clients",
      value: String(report.summary.confirmedClients),
      note: "Confirmed in range",
    },
    {
      label: "New enquiries",
      value: String(report.summary.newEnquiries),
      note: "Submitted in range",
    },
  ];
}

/** Sales and collection bars, shared by the page panel and the A4 print sheet. */
function TrendChart({ points }: { points: ReportChartPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={points}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="label" />
        <YAxis />
        <ChartTooltip formatter={(value) => formatINR(Number(value))} />
        <Bar dataKey="sales" name="Sales" fill="#1e293b" radius={[4, 4, 0, 0]} />
        <Bar dataKey="collections" name="Collections" fill="#f97316" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/**
 * The A4 report sheet: title, selected range, summary metrics, trend chart and
 * trend detail, plus the generation time. Printed alone — `styles.css` hides the
 * CRM shell and the preview toolbar while printing.
 */
function ReportSheet({
  report,
  presetLabel,
  generatedAt,
}: {
  report: ApiSalesReport;
  presetLabel: string;
  generatedAt: Date;
}) {
  const points = toReportChartPoints(report.trend, report.interval);
  const cards = summaryCards(report);
  const undated = undatedRecordCount(report.undated);
  return (
    <article className="crm-report-sheet mx-auto w-full rounded-lg bg-white p-8 text-black shadow-raised sm:p-10">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-black/15 pb-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-black/55">
            Dream Planet
          </p>
          <h2 className="mt-1 font-display text-2xl font-semibold">
            Sales &amp; Collections Report
          </h2>
          <p className="mt-1 text-sm text-black/70">
            {presetLabel} · {formatDateRange(report.range.from, report.range.to)} (UTC)
          </p>
        </div>
        <div className="text-right text-xs text-black/60">
          <p>Generated</p>
          <p className="mt-0.5 text-sm text-black">{format(generatedAt, "d MMM yyyy, HH:mm")}</p>
          <p className="mt-2">Report date range</p>
          <p className="mt-0.5 text-sm text-black">
            {report.range.from} to {report.range.to}
          </p>
        </div>
      </header>
      <section className="crm-report-block mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {cards.map((card) => (
          <div key={card.label} className="rounded-lg border border-black/10 p-3">
            <p className="text-[11px] text-black/55">{card.label}</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">{card.value}</p>
          </div>
        ))}
      </section>
      <section className="crm-report-block mt-6">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-black/55">
          Sales and collection trend ({report.interval === "month" ? "monthly" : "daily"})
        </h3>
        <div className="mt-3 h-64 w-full">
          <TrendChart points={points} />
        </div>
      </section>
      <section className="crm-report-block mt-5">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-black/55">
          Trend detail
        </h3>
        <table className="mt-2 w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-black/15 text-left text-xs text-black/55">
              <th className="py-1.5 font-medium">Bucket</th>
              <th className="py-1.5 text-right font-medium">Sales</th>
              <th className="py-1.5 text-right font-medium">Collections</th>
            </tr>
          </thead>
          <tbody>
            {points.map((point) => (
              <tr key={point.bucket} className="border-b border-black/5">
                <td className="py-1">{point.bucket}</td>
                <td className="py-1 text-right tabular-nums">{formatINR(point.sales)}</td>
                <td className="py-1 text-right tabular-nums">{formatINR(point.collections)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <footer className="mt-6 border-t border-black/15 pt-3 text-xs text-black/55">
        Sales total sums recorded sale amounts; collections sum actual payment receipts. Outstanding
        balances are not included in either figure.
        {undated > 0
          ? ` ${undated} legacy ${undated === 1 ? "record was" : "records were"} excluded because no usable date was stored.`
          : ""}
      </footer>
    </article>
  );
}

/**
 * Print preview mounted straight into `document.body` (like `TourPrintPortal`),
 * so the `@media print` rules in `styles.css` hide the CRM sidebar, header,
 * filters and action buttons and print only the A4 report sheet. Escape or the
 * close button returns the operator to the page behind it.
 */
export function ReportPrintPortal({
  report,
  presetLabel,
  generatedAt,
  onClose,
}: {
  report: ApiSalesReport;
  presetLabel: string;
  generatedAt: Date;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Print preview for the sales report"
      className="crm-print-layer fixed inset-0 z-50 overflow-auto bg-ink/60 p-4 sm:p-8"
    >
      <div className="mx-auto flex w-full max-w-[210mm] flex-col gap-3">
        <div className="crm-print-hide flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-2 shadow-card">
          <p className="px-2 text-sm text-muted-foreground">Print preview · A4 sales report</p>
          <div className="ml-auto flex items-center gap-2">
            <Button size="sm" onClick={() => window.print()}>
              <Printer className="size-4" />
              Print
            </Button>
            <Button variant="ghost" size="icon" aria-label="Close print preview" onClick={onClose}>
              <X className="size-4" />
            </Button>
          </div>
        </div>
        <ReportSheet report={report} presetLabel={presetLabel} generatedAt={generatedAt} />
      </div>
    </div>,
    document.body,
  );
}

interface PrintModel {
  report: ApiSalesReport;
  presetLabel: string;
  generatedAt: Date;
}

/**
 * Reports: sales, actual payment collections, confirmed clients and enquiries
 * for a selected UTC date range. In API mode every figure comes from
 * `GET /crm/reports`; failures show an error with Retry and never fall back to
 * demo numbers. Demo mode (no Firebase config) keeps the local report.
 */
export function ReportsPage() {
  const apiMode = isFirebaseAuthEnabled();
  const db = useDb();
  const [preset, setPreset] = useState<ReportPreset>("This Month");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [appliedCustom, setAppliedCustom] = useState<ApiReportRange | null>(null);
  const [rangeError, setRangeError] = useState("");
  const [printModel, setPrintModel] = useState<PrintModel | null>(null);

  const range = useMemo<ApiReportRange>(() => {
    if (preset === "Custom" && appliedCustom) return appliedCustom;
    return reportPresetRange(preset === "Custom" ? "This Month" : preset);
  }, [preset, appliedCustom]);

  // Demo mode passes null so no API request is made without Firebase config.
  const apiReport = useSalesReport(apiMode ? range : null);
  const demoReport = useMemo(
    () => (apiMode ? null : buildDemoSalesReport(db, range)),
    [apiMode, db, range],
  );
  const report = apiMode ? apiReport.data : demoReport;
  const loading = apiMode && apiReport.loading;
  const error = apiMode ? apiReport.error : null;
  const chartPoints = useMemo(
    () => toReportChartPoints(report?.trend ?? [], report?.interval ?? "day"),
    [report],
  );

  const selectPreset = (next: ReportPreset) => {
    setRangeError("");
    if (next === "Custom") {
      // Prefill with the window on screen so the report keeps its range until Apply.
      setCustomFrom(range.from);
      setCustomTo(range.to);
      setAppliedCustom(range);
    }
    setPreset(next);
  };

  const applyCustomRange = () => {
    const message = validateReportRange(customFrom, customTo);
    if (message) {
      setRangeError(message);
      return;
    }
    setRangeError("");
    setAppliedCustom({ from: customFrom, to: customTo });
  };

  const exportCsv = () => {
    if (!report) return;
    const filename = downloadReportCsv(report);
    toast.success("CSV exported", { description: filename });
  };

  const openPrint = () => {
    if (!report) return;
    setPrintModel({ report, presetLabel: preset, generatedAt: new Date() });
  };

  const canExport = report !== null && !loading && error === null;
  const rangeSummary = report ? formatDateRange(report.range.from, report.range.to) : "";
  const undatedCount = report ? undatedRecordCount(report.undated) : 0;

  return (
    <div>
      <PageHeader
        title="Reports"
        description={
          apiMode
            ? "Live sales, payment collections, confirmed clients and enquiries from the Dream Planet API for the selected date range."
            : "Generate business reports for a selected date range."
        }
      >
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={openPrint} disabled={!canExport}>
            <Printer className="size-4" />
            Print
          </Button>
          <Button variant="outline" onClick={exportCsv} disabled={!canExport}>
            <Download className="size-4" />
            Export CSV
          </Button>
        </div>
      </PageHeader>
      <div className="mb-5 flex flex-wrap gap-2">
        {REPORT_PRESETS.map((option) => (
          <Button
            key={option}
            variant={preset === option ? "default" : "outline"}
            size="sm"
            onClick={() => selectPreset(option)}
          >
            {option}
          </Button>
        ))}
      </div>
      {preset === "Custom" ? (
        <div className="mb-5 flex flex-wrap items-end gap-3">
          <Field label="Start date" htmlFor="report-start-date">
            <Input
              id="report-start-date"
              type="date"
              value={customFrom}
              onChange={(event) => setCustomFrom(event.target.value)}
              className="w-44 bg-card"
            />
          </Field>
          <Field label="End date" htmlFor="report-end-date">
            <Input
              id="report-end-date"
              type="date"
              value={customTo}
              onChange={(event) => setCustomTo(event.target.value)}
              className="w-44 bg-card"
            />
          </Field>
          <Button variant="outline" onClick={applyCustomRange}>
            Apply
          </Button>
        </div>
      ) : null}
      {rangeError ? (
        <p role="alert" className="mb-4 text-sm font-medium text-destructive">
          {rangeError}
        </p>
      ) : null}
      {loading ? (
        <div className="rounded-xl border border-border bg-card">
          <CatalogLoading label="report" />
        </div>
      ) : error ? (
        <div className="rounded-xl border border-border bg-card">
          <CatalogErrorState
            title="Report couldn't be loaded"
            message={error}
            onRetry={apiReport.reload}
          />
        </div>
      ) : report ? (
        <>
          <p className="mb-3 text-xs text-muted-foreground">
            {apiMode
              ? `Reporting window: ${rangeSummary} (UTC) · ${report.interval === "month" ? "monthly" : "daily"} buckets`
              : `Selected range: ${preset} · demonstration reporting data`}
          </p>
          {isReportEmpty(report) ? (
            <div className="rounded-xl border border-border bg-card">
              <EmptyState
                icon={<BarChart3 className="size-5" />}
                title="No report data for this range"
                description="No sales, payment receipts, confirmed clients or enquiries were recorded in this UTC date range. Try a wider date range."
              />
            </div>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {summaryCards(report).map((card) => (
                  <Panel key={card.label}>
                    <p className="text-xs text-muted-foreground">{card.label}</p>
                    <p className="mt-2 text-2xl font-semibold tabular-nums">{card.value}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{card.note}</p>
                  </Panel>
                ))}
              </div>
              {undatedCount > 0 ? (
                <p className="mt-3 text-xs text-muted-foreground">
                  {undatedCount} legacy {undatedCount === 1 ? "record" : "records"} without a usable
                  date {undatedCount === 1 ? "was" : "were"} excluded from this report.
                </p>
              ) : null}
              <div className="mt-5">
                <Panel
                  title="Sales and collection trend"
                  description={`${report.interval === "month" ? "Monthly" : "Daily"} buckets · ${rangeSummary}`}
                >
                  <div className="h-72">
                    <TrendChart points={chartPoints} />
                  </div>
                </Panel>
              </div>
            </>
          )}
        </>
      ) : null}
      {printModel ? (
        <ReportPrintPortal
          report={printModel.report}
          presetLabel={printModel.presetLabel}
          generatedAt={printModel.generatedAt}
          onClose={() => setPrintModel(null)}
        />
      ) : null}
    </div>
  );
}

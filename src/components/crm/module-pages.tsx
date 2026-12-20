import { useMemo, useState } from "react";
import {
  BarChart3,
  Download,
  FileText,
  Grid2X2,
  List,
  Plus,
  Printer,
  Upload,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  Bar,
  BarChart,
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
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
import { MediaUploadDialog } from "./media-upload";
import { TourPrintPortal } from "./tour-confirmation";
import {
  ConfirmDialog,
  EmptyState,
  Field,
  PageHeader,
  Panel,
  RemoteImage,
  SearchInput,
  StatusBadge,
} from "./ui";
import type { ApiMediaRecord } from "@/lib/crm/api-catalog";
import { errorMessage, fieldErrors } from "@/lib/crm/api-client";
import {
  useConfirmedClientsCatalog,
  useDestinationsCatalog,
  usePackagesCatalog,
  usePaymentsCatalog,
  useSalesCatalog,
  type PaymentDraft,
} from "@/lib/crm/catalog";
import { formatDateRange, formatINR } from "@/lib/crm/format";
import { crmHead } from "@/lib/crm/head";
import {
  formatFileSize,
  isPdfMediaRecord,
  mediaDisplayName,
  useMediaLibrary,
} from "@/lib/crm/media";
import { useDb } from "@/lib/crm/store";
import { downloadTourConfirmationPdf } from "@/lib/crm/tour-document";
import { PAYMENT_METHODS } from "@/lib/crm/types";
import type {
  ConfirmedClient,
  Destination,
  PaymentRecord,
  SaleRecord,
  TravelPackage,
} from "@/lib/crm/types";

export { FormSettingsPage } from "./form-settings";

export const moduleHead = (title: string, description: string) => crmHead(title, description);

export function MediaLibraryPage() {
  const media = useMediaLibrary();
  const [view, setView] = useState<"grid" | "list">("grid");
  const [query, setQuery] = useState("");
  const [folder, setFolder] = useState("all");
  const [type, setType] = useState<"all" | "image" | "pdf">("all");
  const [uploadOpen, setUploadOpen] = useState(false);
  const folderOf = (record: ApiMediaRecord) => {
    const parent = record.objectKey.split("/").slice(0, -1).join("/");
    return parent || "—";
  };
  const folders = [...new Set(media.records.map((record) => folderOf(record)))];
  const needle = query.trim().toLowerCase();
  const filtered = media.records.filter((record) => {
    const pdf = isPdfMediaRecord(record);
    return (
      `${record.key} ${record.objectKey} ${record.filename ?? ""}`.toLowerCase().includes(needle) &&
      (folder === "all" || folderOf(record) === folder) &&
      (type === "all" || (type === "pdf" ? pdf : !pdf))
    );
  });
  const metaOf = (record: ApiMediaRecord) =>
    [record.contentType, formatFileSize(record.size)]
      .filter((part): part is string => typeof part === "string" && part.length > 0)
      .join(" · ");
  return (
    <div>
      <PageHeader
        title="Media Library"
        description="Every image and PDF the CRM manages is stored in Cloudflare R2. Records are read from the Dream Planet media API, which resolves each key to its R2 public URL."
      >
        <Button onClick={() => setUploadOpen(true)}>
          <Upload className="size-4" />
          Upload
        </Button>
      </PageHeader>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Search media by key, file name or object key"
        />
        <Select
          value={type}
          onValueChange={(value) => setType(value === "image" || value === "pdf" ? value : "all")}
        >
          <SelectTrigger aria-label="Media type" className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All types</SelectItem>
            <SelectItem value="image">Images</SelectItem>
            <SelectItem value="pdf">PDFs</SelectItem>
          </SelectContent>
        </Select>
        <Select value={folder} onValueChange={setFolder}>
          <SelectTrigger aria-label="Media folder" className="w-52">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All folders</SelectItem>
            {folders.map((name) => (
              <SelectItem key={name} value={name}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="ml-auto flex rounded-md border border-border p-1">
          <Button
            variant={view === "grid" ? "secondary" : "ghost"}
            size="icon"
            onClick={() => setView("grid")}
            aria-label="Grid view"
          >
            <Grid2X2 className="size-4" />
          </Button>
          <Button
            variant={view === "list" ? "secondary" : "ghost"}
            size="icon"
            onClick={() => setView("list")}
            aria-label="List view"
          >
            <List className="size-4" />
          </Button>
        </div>
      </div>
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        {media.loading ? (
          <CatalogLoading label="media" />
        ) : media.error ? (
          <CatalogErrorState
            title="Media couldn't be loaded"
            message={media.error}
            onRetry={media.reload}
          />
        ) : filtered.length === 0 ? (
          <p className="px-6 py-16 text-center text-sm text-muted-foreground">
            {media.records.length === 0
              ? "No media records exist in the Dream Planet media API yet."
              : "No media matches the current search or folder."}
          </p>
        ) : view === "grid" ? (
          <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filtered.map((record) => {
              const pdf = isPdfMediaRecord(record);
              const meta = metaOf(record);
              return (
                <article
                  key={record.key}
                  className="overflow-hidden rounded-xl border border-border bg-card"
                >
                  {pdf ? (
                    <div className="flex h-40 w-full flex-col items-center justify-center gap-2 bg-muted/60 px-4 text-center">
                      <FileText className="size-8 text-muted-foreground" />
                      <span className="w-full truncate text-sm font-medium text-foreground">
                        {mediaDisplayName(record)}
                      </span>
                      <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        PDF document
                      </span>
                    </div>
                  ) : (
                    <RemoteImage
                      src={record.url ?? ""}
                      alt={record.key}
                      className="h-40 w-full bg-muted object-cover"
                    />
                  )}
                  <div className="p-3">
                    <p className="truncate text-sm font-semibold">
                      {pdf ? mediaDisplayName(record) : record.key}
                    </p>
                    <p className="mt-1 truncate text-xs text-muted-foreground">
                      {record.objectKey}
                    </p>
                    {meta ? (
                      <p className="mt-1 truncate text-xs text-muted-foreground">{meta}</p>
                    ) : null}
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <StatusBadge tone={record.url ? "success" : "warning"}>
                        {record.url ? "R2 URL ready" : "No R2 URL"}
                      </StatusBadge>
                      {record.url ? (
                        <a
                          href={record.url}
                          target="_blank"
                          rel="noreferrer"
                          className="shrink-0 text-xs font-medium text-primary underline"
                        >
                          {pdf ? "Open PDF" : "Open image"}
                        </a>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          {record.published === false ? "Draft" : "Published"}
                        </span>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Key</TableHead>
                <TableHead>File</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Folder</TableHead>
                <TableHead>R2</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((record) => {
                const pdf = isPdfMediaRecord(record);
                return (
                  <TableRow key={record.key}>
                    <TableCell className="font-medium">{record.key}</TableCell>
                    <TableCell className="max-w-56 truncate text-xs">
                      {pdf ? mediaDisplayName(record) : record.objectKey}
                    </TableCell>
                    <TableCell>
                      <StatusBadge tone={pdf ? "info" : "neutral"}>
                        {pdf ? "PDF" : "Image"}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="text-xs">{folderOf(record)}</TableCell>
                    <TableCell>
                      {record.url ? (
                        <a
                          href={record.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs font-medium text-primary underline"
                        >
                          {pdf ? "Open PDF" : "Open image"}
                        </a>
                      ) : (
                        <StatusBadge tone="warning">No R2 URL</StatusBadge>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </div>
      <p className="mt-4 text-xs text-muted-foreground">
        Images and PDFs are uploaded straight to Cloudflare R2 through the secure backend; Firestore
        stores only the media key and metadata, and nothing is kept in browser storage.
      </p>
      <MediaUploadDialog open={uploadOpen} onOpenChange={setUploadOpen} />
    </div>
  );
}

export function SalesPage() {
  const sales = useSalesCatalog();
  const packages = usePackagesCatalog();
  const destinations = useDestinationsCatalog();
  const [query, setQuery] = useState("");
  const [month, setMonth] = useState("all");
  const [packageFilter, setPackageFilter] = useState("all");
  const [editing, setEditing] = useState<SaleRecord | "new" | null>(null);
  const [deleting, setDeleting] = useState<SaleRecord | null>(null);
  const filtered = sales.items.filter(
    (s) =>
      `${s.customerName} ${s.packageName} ${s.destination}`
        .toLowerCase()
        .includes(query.toLowerCase()) &&
      (month === "all" || s.saleDate.slice(5, 7) === month) &&
      (packageFilter === "all" || s.packageName === packageFilter),
  );
  const total = filtered.reduce((n, s) => n + s.saleAmount, 0);
  const received = filtered.reduce((n, s) => n + s.advanceAmount, 0);
  const chart = useMemo(() => {
    const buckets = new Map<string, number>();
    filtered.forEach((sale) => {
      const key = sale.saleDate.slice(0, 7);
      buckets.set(key, (buckets.get(key) ?? 0) + sale.saleAmount);
    });
    return [...buckets.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, revenue]) => ({
        month: new Date(`${key}-01T00:00:00`).toLocaleDateString("en-IN", { month: "short" }),
        revenue,
      }));
  }, [filtered]);
  const packageNames = [...new Set(sales.items.map((s) => s.packageName).filter(Boolean))];
  return (
    <div>
      <PageHeader
        title="Sales"
        description={
          sales.usingApi
            ? "Manual sales records and booking revenue, saved to the Dream Planet API."
            : "Manage manual sales records and booking revenue. Demo records are clearly separated from live customer data."
        }
      >
        <Button onClick={() => setEditing("new")}>
          <Plus className="size-4" />
          Add sale
        </Button>
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput value={query} onChange={setQuery} placeholder="Search sales" />
        <Select value={month} onValueChange={setMonth}>
          <SelectTrigger aria-label="Sales month" className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All months</SelectItem>
            {["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"].map((m) => (
              <SelectItem key={m} value={m}>
                {new Date(`2026-${m}-01`).toLocaleDateString("en-IN", { month: "long" })}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={packageFilter} onValueChange={setPackageFilter}>
          <SelectTrigger aria-label="Package" className="w-52">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All packages</SelectItem>
            {packageNames.map((p) => (
              <SelectItem key={p} value={p}>
                {p}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Total sales", formatINR(total), "Selected records"],
          ["Bookings", String(filtered.length), "Sales records"],
          ["Advance received", formatINR(received), "Payments collected"],
          [
            "Average sale",
            formatINR(filtered.length ? Math.round(total / filtered.length) : 0),
            "Per booking",
          ],
        ].map(([label, value, note]) => (
          <Panel key={label}>
            <p className="text-xs font-medium text-muted-foreground">{label}</p>
            <p className="mt-2 text-2xl font-semibold">{value}</p>
            <p className="mt-1 text-xs text-muted-foreground">{note}</p>
          </Panel>
        ))}
      </div>
      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Panel title="Monthly revenue" description="Revenue chart for the displayed sales records">
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chart}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="month" />
                <YAxis />
                <ChartTooltip />
                <Bar dataKey="revenue" fill="#f97316" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
        <Panel title="Revenue trend" description="Revenue comparison by month">
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chart}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="month" />
                <YAxis />
                <ChartTooltip />
                <Line type="monotone" dataKey="revenue" stroke="#f97316" strokeWidth={3} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>
      <div className="mt-3 overflow-hidden rounded-xl border border-border bg-card">
        {sales.loading ? (
          <CatalogLoading label="sales" />
        ) : sales.error ? (
          <CatalogErrorState
            title="Sales couldn't be loaded"
            message={sales.error}
            onRetry={sales.reload}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Customer</TableHead>
                <TableHead>Package</TableHead>
                <TableHead>Travel date</TableHead>
                <TableHead>Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-24">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-sm text-muted-foreground">
                    No sales match this view.
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="font-medium">
                      {s.customerName}
                      <p className="text-xs text-muted-foreground">{s.phone}</p>
                    </TableCell>
                    <TableCell>
                      {s.packageName}
                      <p className="text-xs text-muted-foreground">{s.destination}</p>
                    </TableCell>
                    <TableCell>{s.travelDate}</TableCell>
                    <TableCell>{formatINR(s.saleAmount)}</TableCell>
                    <TableCell>
                      <StatusBadge tone={s.paymentStatus === "Paid" ? "success" : "warning"}>
                        {s.paymentStatus}
                      </StatusBadge>
                    </TableCell>
                    <TableCell>
                      <div className="flex gap-1">
                        <Button variant="ghost" size="sm" onClick={() => setEditing(s)}>
                          Edit
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-destructive"
                          onClick={() => setDeleting(s)}
                        >
                          Delete
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        )}
      </div>
      {editing ? (
        <SaleEditor
          initial={editing === "new" ? null : editing}
          packages={packages.items}
          destinations={destinations.items}
          usingApi={sales.usingApi}
          onSubmit={async (record) => {
            if (editing !== "new" && editing) await sales.update(record);
            else await sales.create(record);
          }}
          onClose={() => setEditing(null)}
        />
      ) : null}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete ${deleting?.customerName ?? "sale"}?`}
        description={
          sales.usingApi
            ? "This removes the sale record from the Dream Planet API."
            : "This demo sale will be removed and dashboard totals will update."
        }
        confirmLabel="Delete sale"
        onConfirm={() => {
          if (!deleting) return;
          const target = deleting;
          setDeleting(null);
          void sales.remove(target.id).catch((error) => {
            toast.error(`Couldn't delete ${target.customerName || "sale"}`, {
              description: errorMessage(error),
            });
          });
        }}
      />
    </div>
  );
}

function SaleEditor({
  initial,
  packages,
  destinations,
  usingApi,
  onSubmit,
  onClose,
}: {
  initial: SaleRecord | null;
  packages: TravelPackage[];
  destinations: Destination[];
  usingApi: boolean;
  onSubmit: (record: SaleRecord) => Promise<void>;
  onClose: () => void;
}) {
  const [record, setRecord] = useState<SaleRecord>(
    initial ?? {
      id: "",
      customerName: "",
      phone: "",
      packageId: "",
      packageName: "",
      destination: "",
      travelDate: "",
      travellers: 1,
      saleAmount: 0,
      advanceAmount: 0,
      remainingAmount: 0,
      saleDate: new Date().toISOString().slice(0, 10),
      source: "",
      notes: "",
      paymentStatus: "Pending",
    },
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  // The API stores the package slug only. Demo records matched by title resolve to the same slug.
  const packageId =
    record.packageId || packages.find((p) => p.title === record.packageName)?.id || "";
  const selectedPackage = packages.find((p) => p.id === packageId || p.slug === packageId);
  // Destination follows the chosen package, exactly as the packages catalog defines it.
  const destinationName = selectedPackage
    ? (destinations.find(
        (d) => d.id === selectedPackage.destinationId || d.slug === selectedPackage.destinationId,
      )?.name ?? selectedPackage.destinationId)
    : record.destination;
  const missingPackage = packageId.length > 0 && !selectedPackage;
  const patch = (value: Partial<SaleRecord>) => setRecord((current) => ({ ...current, ...value }));
  const save = async () => {
    if (!record.customerName.trim() || !record.phone.trim()) {
      setError("Customer name and contact number are required.");
      return;
    }
    if (!packageId) {
      setError("Choose the package this sale belongs to.");
      return;
    }
    if (!record.travelDate || !record.saleDate) {
      setError("Travel date and sale date are required.");
      return;
    }
    if (Number(record.saleAmount) <= 0) {
      setError("Sale amount must be greater than zero.");
      return;
    }
    if (Number(record.advanceAmount) > Number(record.saleAmount)) {
      setError("Advance amount cannot exceed the sale amount.");
      return;
    }
    setError("");
    setSaving(true);
    try {
      // Remaining balance and payment status are derived by the API, so they are never sent.
      await onSubmit({
        ...record,
        packageId,
        packageName: selectedPackage?.title ?? packageId,
        destination: destinationName,
      });
      onClose();
    } catch (caught) {
      const parsed = fieldErrors(caught, [
        "customerName",
        "phone",
        "packageId",
        "travelDate",
        "travellers",
        "saleAmount",
        "advanceAmount",
        "saleDate",
        "source",
        "notes",
      ]);
      setError(parsed.form ?? (Object.values(parsed.fields).join(" ") || errorMessage(caught)));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{initial ? "Edit sale" : "Add sale"}</DialogTitle>
          <DialogDescription>
            Fields marked * are required.
            {usingApi ? " Remaining balance and payment status are calculated by the server." : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Customer name" required>
            <Input
              value={record.customerName}
              onChange={(e) => patch({ customerName: e.target.value })}
            />
          </Field>
          <Field label="Contact number" required>
            <Input value={record.phone} onChange={(e) => patch({ phone: e.target.value })} />
          </Field>
          <Field
            label="Package"
            required
            hint={
              packages.length === 0
                ? "No packages are available yet. Add a package first."
                : undefined
            }
          >
            <Select value={packageId} onValueChange={(value) => patch({ packageId: value })}>
              <SelectTrigger>
                <SelectValue placeholder="Select package" />
              </SelectTrigger>
              <SelectContent>
                {missingPackage ? (
                  <SelectItem value={packageId}>
                    {packageId} (not in the package catalog)
                  </SelectItem>
                ) : null}
                {packages.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Destination" hint="Taken from the selected package.">
            <Input value={destinationName} readOnly />
          </Field>
          <Field label="Travel date" required>
            <Input
              type="date"
              value={record.travelDate}
              onChange={(e) => patch({ travelDate: e.target.value })}
            />
          </Field>
          <Field label="Travellers">
            <Input
              type="number"
              min="1"
              max="100"
              value={record.travellers}
              onChange={(e) => patch({ travellers: Number(e.target.value) })}
            />
          </Field>
          <Field label="Sale amount" required>
            <Input
              type="number"
              min="0"
              step="1"
              value={record.saleAmount}
              onChange={(e) => patch({ saleAmount: Number(e.target.value) })}
            />
          </Field>
          <Field label="Advance received">
            <Input
              type="number"
              min="0"
              step="1"
              value={record.advanceAmount}
              onChange={(e) => patch({ advanceAmount: Number(e.target.value) })}
            />
          </Field>
          <Field label="Sale date" required>
            <Input
              type="date"
              value={record.saleDate}
              onChange={(e) => patch({ saleDate: e.target.value })}
            />
          </Field>
          <Field label="Sales source">
            <Input value={record.source} onChange={(e) => patch({ source: e.target.value })} />
          </Field>
          <Field label="Notes" className="sm:col-span-2">
            <Textarea value={record.notes} onChange={(e) => patch({ notes: e.target.value })} />
          </Field>
        </div>
        {error ? (
          <p role="alert" className="text-sm font-medium text-destructive">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={saving}>
            {saving ? "Saving…" : initial ? "Save sale" : "Add sale"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type PaymentEditorTarget = { mode: "new" } | { mode: "edit"; rowId: string; receiptId: string };

export function PaymentsPage() {
  const payments = usePaymentsCatalog();
  const sales = useSalesCatalog();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [editing, setEditing] = useState<PaymentEditorTarget | null>(null);
  const [deleting, setDeleting] = useState<{
    row: PaymentRecord;
    receipt: PaymentRecord["history"][number];
  } | null>(null);
  const filtered = payments.items.filter(
    (p) =>
      `${p.customerName} ${p.packageName}`.toLowerCase().includes(query.toLowerCase()) &&
      (statusFilter === "all" || p.status === statusFilter),
  );
  const received = filtered.reduce((n, p) => n + p.amountPaid, 0);
  const outstanding = filtered.reduce((n, p) => n + p.remainingAmount, 0);
  return (
    <div>
      <PageHeader
        title="Payments"
        description={
          payments.usingApi
            ? "Money received against bookings, with balances derived from each sale and its receipts. Saved to the Dream Planet API."
            : "Track received payments and outstanding booking balances."
        }
      >
        <Button onClick={() => setEditing({ mode: "new" })}>
          <Plus className="size-4" />
          Add payment
        </Button>
      </PageHeader>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Payments received", formatINR(received), "Advance plus recorded receipts"],
          ["Outstanding", formatINR(outstanding), "Remaining customer balances"],
          [
            "Settled bookings",
            String(filtered.filter((p) => p.status === "Paid").length),
            "Fully paid bookings",
          ],
          [
            "Balance due",
            String(filtered.filter((p) => p.remainingAmount > 0).length),
            "Bookings with a balance",
          ],
        ].map(([label, value, note]) => (
          <Panel key={label}>
            <p className="text-xs font-medium text-muted-foreground">{label}</p>
            <p className="mt-2 text-2xl font-semibold">{value}</p>
            <p className="mt-1 text-xs text-muted-foreground">{note}</p>
          </Panel>
        ))}
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <SearchInput value={query} onChange={setQuery} placeholder="Search payments" />
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger aria-label="Payment status" className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {["Pending", "Partially Paid", "Paid", "Overdue", "Refunded"].map((status) => (
              <SelectItem key={status} value={status}>
                {status}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="mt-3 overflow-hidden rounded-xl border border-border bg-card">
        {payments.loading ? (
          <CatalogLoading label="payments" />
        ) : payments.error ? (
          <CatalogErrorState
            title="Payments couldn't be loaded"
            message={payments.error}
            onRetry={payments.reload}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Customer</TableHead>
                <TableHead>Package</TableHead>
                <TableHead>Paid</TableHead>
                <TableHead>Remaining</TableHead>
                <TableHead>Last payment</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-24">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-sm text-muted-foreground">
                    No payments match this view.
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((p) => {
                  const latest = p.history[0];
                  return (
                    <TableRow key={p.id}>
                      <TableCell className="font-medium">
                        {p.customerName}
                        <p className="text-xs text-muted-foreground">{p.phone}</p>
                      </TableCell>
                      <TableCell>{p.packageName}</TableCell>
                      <TableCell>
                        {formatINR(p.amountPaid)}
                        <p className="text-xs text-muted-foreground">
                          of {formatINR(p.totalAmount)}
                        </p>
                      </TableCell>
                      <TableCell>{formatINR(p.remainingAmount)}</TableCell>
                      <TableCell>
                        {p.paymentDate}
                        <p className="text-xs text-muted-foreground">{p.method}</p>
                      </TableCell>
                      <TableCell>
                        <StatusBadge
                          tone={
                            p.status === "Paid"
                              ? "success"
                              : p.status === "Overdue"
                                ? "danger"
                                : "warning"
                          }
                        >
                          {p.status}
                        </StatusBadge>
                      </TableCell>
                      <TableCell>
                        <div className="flex gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={!latest}
                            title={latest ? undefined : "No recorded receipts"}
                            onClick={() =>
                              latest &&
                              setEditing({ mode: "edit", rowId: p.id, receiptId: latest.id })
                            }
                          >
                            Edit
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-destructive"
                            disabled={!latest}
                            title={latest ? undefined : "No recorded receipts"}
                            onClick={() => latest && setDeleting({ row: p, receipt: latest })}
                          >
                            Delete
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        )}
      </div>
      {editing ? (
        <PaymentEditor
          target={editing}
          rows={payments.items}
          sales={sales.items}
          usingApi={payments.usingApi}
          onSubmit={async (receiptId, draft) => {
            if (receiptId) await payments.update(receiptId, draft);
            else await payments.create(draft);
          }}
          onClose={() => setEditing(null)}
        />
      ) : null}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete payment of ${deleting ? formatINR(deleting.receipt.amount) : "payment"}?`}
        description={
          deleting && deleting.row.history.length > 1
            ? `This removes the latest receipt for ${deleting.row.customerName}. Earlier receipts stay recorded and the balance is recalculated.`
            : payments.usingApi
              ? "This removes the receipt from the Dream Planet API and recalculates the booking balance."
              : "This removes the receipt from the demo store and recalculates the booking balance."
        }
        confirmLabel="Delete payment"
        onConfirm={() => {
          if (!deleting) return;
          const target = deleting;
          setDeleting(null);
          void payments.remove(target.receipt.id).catch((error) => {
            toast.error(
              `Couldn't delete the payment for ${target.row.customerName || "this booking"}`,
              { description: errorMessage(error) },
            );
          });
        }}
      />
    </div>
  );
}

function PaymentEditor({
  target,
  rows,
  sales,
  usingApi,
  onSubmit,
  onClose,
}: {
  target: PaymentEditorTarget;
  rows: PaymentRecord[];
  sales: SaleRecord[];
  usingApi: boolean;
  onSubmit: (receiptId: string | null, draft: PaymentDraft) => Promise<void>;
  onClose: () => void;
}) {
  const row =
    target.mode === "edit" ? (rows.find((item) => item.id === target.rowId) ?? null) : null;
  const receipts = row?.history ?? [];
  const [receiptId, setReceiptId] = useState(target.mode === "edit" ? target.receiptId : "");
  const receipt = receipts.find((entry) => entry.id === receiptId) ?? receipts[0] ?? null;
  const draftFrom = (
    entry: PaymentRecord["history"][number] | null,
    saleId: string,
  ): PaymentDraft =>
    entry
      ? {
          saleId,
          amount: entry.amount,
          method: entry.method,
          paymentDate: entry.date,
          reference: entry.reference,
          notes: entry.notes ?? "",
        }
      : {
          saleId,
          amount: 0,
          method: "Bank transfer",
          paymentDate: new Date().toISOString().slice(0, 10),
          reference: "",
          notes: "",
        };
  const [draft, setDraft] = useState<PaymentDraft>(() => draftFrom(receipt, row?.id ?? ""));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const patch = (value: Partial<PaymentDraft>) => setDraft((current) => ({ ...current, ...value }));
  // In create mode the editor shows what the chosen booking still owes: a booking that already
  // has a row keeps its derived balance, the others only have the advance on record.
  const selectedSale =
    target.mode === "new" ? sales.find((item) => item.id === draft.saleId) : null;
  const existingRow = target.mode === "new" ? rows.find((item) => item.id === draft.saleId) : null;
  const outstanding =
    existingRow?.remainingAmount ??
    (selectedSale ? Math.max(0, selectedSale.saleAmount - selectedSale.advanceAmount) : 0);
  const selectReceipt = (value: string) => {
    setReceiptId(value);
    const entry = receipts.find((item) => item.id === value) ?? null;
    if (entry) setDraft(draftFrom(entry, row?.id ?? ""));
  };
  const save = async () => {
    if (target.mode === "edit" && (!receipt || !receipts.some((entry) => entry.id === receiptId))) {
      setError("That payment no longer exists.");
      return;
    }
    if (target.mode === "new" && !draft.saleId) {
      setError("Choose the sale this payment belongs to.");
      return;
    }
    const amount = Number(draft.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Payment amount must be greater than zero.");
      return;
    }
    if (!Number.isInteger(amount)) {
      setError("Payment amount must be a whole number of rupees.");
      return;
    }
    if (!draft.paymentDate) {
      setError("Payment date is required.");
      return;
    }
    setError("");
    setSaving(true);
    try {
      // Only receipt fields are sent; booking balances and status are derived by the API.
      await onSubmit(target.mode === "edit" ? receiptId : null, { ...draft, amount });
      onClose();
    } catch (caught) {
      const parsed = fieldErrors(caught, [
        "saleId",
        "amount",
        "method",
        "paymentDate",
        "reference",
        "notes",
      ]);
      setError(parsed.form ?? (Object.values(parsed.fields).join(" ") || errorMessage(caught)));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{target.mode === "edit" ? "Edit payment" : "Add payment"}</DialogTitle>
          <DialogDescription>
            Fields marked * are required. Payments are recorded against a sale, and the booking
            balance is derived from the sale plus its receipts.
            {usingApi ? " Balances are calculated by the server." : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          {target.mode === "edit" ? (
            <>
              <Field label="Booking">
                <Input
                  value={
                    row ? `${row.customerName} · ${row.packageName}` : "Booking no longer exists"
                  }
                  readOnly
                />
              </Field>
              {receipts.length > 1 ? (
                <Field label="Receipt" required hint="Pick which receipt to change.">
                  <Select value={receipt?.id ?? ""} onValueChange={selectReceipt}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {receipts.map((entry) => (
                        <SelectItem key={entry.id} value={entry.id}>
                          {entry.date} · {formatINR(entry.amount)} · {entry.method}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              ) : (
                <Field label="Receipt">
                  <Input
                    value={receipt ? `${receipt.date} · ${receipt.method}` : "No receipt"}
                    readOnly
                  />
                </Field>
              )}
            </>
          ) : (
            <Field
              label="Sale"
              required
              className="sm:col-span-2"
              hint={
                sales.length === 0 ? "No sales are available yet. Add a sale first." : undefined
              }
            >
              <Select value={draft.saleId} onValueChange={(value) => patch({ saleId: value })}>
                <SelectTrigger>
                  <SelectValue placeholder="Select sale" />
                </SelectTrigger>
                <SelectContent>
                  {sales.map((sale) => (
                    <SelectItem key={sale.id} value={sale.id}>
                      {sale.customerName} · {sale.packageName} · {formatINR(sale.saleAmount)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
          <Field
            label="Amount received"
            required
            hint={
              target.mode === "new" && selectedSale
                ? `Outstanding balance ${formatINR(outstanding)}`
                : undefined
            }
          >
            <Input
              type="number"
              min="1"
              step="1"
              value={draft.amount}
              onChange={(e) => patch({ amount: Number(e.target.value) })}
            />
          </Field>
          <Field label="Payment date" required>
            <Input
              type="date"
              value={draft.paymentDate}
              onChange={(e) => patch({ paymentDate: e.target.value })}
            />
          </Field>
          <Field label="Payment method" required>
            <Select value={draft.method} onValueChange={(method) => patch({ method })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAYMENT_METHODS.map((method) => (
                  <SelectItem key={method} value={method}>
                    {method}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Reference ID">
            <Input
              value={draft.reference}
              onChange={(e) => patch({ reference: e.target.value })}
              placeholder="UTR, receipt or cheque number"
            />
          </Field>
          <Field label="Notes" className="sm:col-span-2">
            <Textarea value={draft.notes} onChange={(e) => patch({ notes: e.target.value })} />
          </Field>
        </div>
        {error ? (
          <p role="alert" className="text-sm font-medium text-destructive">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={saving}>
            {saving ? "Saving…" : target.mode === "edit" ? "Save payment" : "Add payment"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ConfirmedClientsPage() {
  const clientsCatalog = useConfirmedClientsCatalog();
  const packages = usePackagesCatalog();
  const destinations = useDestinationsCatalog();
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<ConfirmedClient | "new" | null>(null);
  const [deleting, setDeleting] = useState<ConfirmedClient | null>(null);
  // Set while the print preview is mounted; the portal renders the A4 confirmation.
  const [printing, setPrinting] = useState<ConfirmedClient | null>(null);
  const [selected, setSelected] = useState("");
  const clients = clientsCatalog.items;
  const filtered = clients.filter((c) =>
    `${c.fullName} ${c.packageName} ${c.destination}`.toLowerCase().includes(query.toLowerCase()),
  );
  // The detail panel follows the list, so deleting the selected client or filtering it
  // out falls back to the first visible record instead of showing a stale one.
  const client = filtered.find((c) => c.id === selected) ?? filtered[0];
  // The PDF renderer loads jsPDF on demand inside a client-only function, so the
  // download resolves a tick after the click and only reports once the file is saved.
  const downloadPdf = async (record: ConfirmedClient) => {
    try {
      const fileName = await downloadTourConfirmationPdf(record);
      toast.success("Tour confirmation downloaded", { description: fileName });
    } catch (caught) {
      toast.error("Couldn't create the PDF", {
        description: errorMessage(caught),
      });
    }
  };
  return (
    <div>
      <PageHeader
        title="Confirmed Clients"
        description={
          clientsCatalog.usingApi
            ? "Confirmed tours, travellers, payments and documents, read from and saved to the Dream Planet API."
            : "Central record for confirmed tours, travellers, payments and documents. Demo records stay in this browser."
        }
      >
        <Button onClick={() => setEditing("new")}>
          <Plus className="size-4" />
          Add confirmed client
        </Button>
      </PageHeader>
      <SearchInput value={query} onChange={setQuery} placeholder="Search confirmed clients" />
      <div className="mt-4 grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          {clientsCatalog.loading ? (
            <CatalogLoading label="confirmed clients" />
          ) : clientsCatalog.error ? (
            <CatalogErrorState
              title="Confirmed clients couldn't be loaded"
              message={clientsCatalog.error}
              onRetry={clientsCatalog.reload}
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={<Users className="size-5" />}
              title={
                clients.length === 0 ? "No confirmed clients yet" : "No confirmed clients match"
              }
              description={
                clients.length === 0
                  ? "Convert a confirmed enquiry or add a booking to start tracking tours."
                  : "Try a different customer name, package or destination."
              }
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Customer</TableHead>
                  <TableHead>Tour</TableHead>
                  <TableHead>Travel dates</TableHead>
                  <TableHead>Remaining</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((c) => (
                  <TableRow
                    key={c.id}
                    className={client?.id === c.id ? "bg-accent/50" : "cursor-pointer"}
                    onClick={() => setSelected(c.id)}
                  >
                    <TableCell className="font-medium">
                      {c.fullName}
                      <p className="text-xs text-muted-foreground">{c.phone}</p>
                    </TableCell>
                    <TableCell>
                      {c.packageName}
                      <p className="text-xs text-muted-foreground">{c.destination}</p>
                    </TableCell>
                    <TableCell>{formatDateRange(c.startDate, c.endDate)}</TableCell>
                    <TableCell>{formatINR(c.remainingAmount)}</TableCell>
                    <TableCell>
                      <div className="flex gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditing(c);
                          }}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-destructive"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleting(c);
                          }}
                        >
                          Delete
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
        {client ? (
          <Panel
            title={client.fullName}
            description={`${client.packageName} · ${client.destination}`}
          >
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <dt className="text-muted-foreground">Travel dates</dt>
              <dd>{formatDateRange(client.startDate, client.endDate)}</dd>
              <dt className="text-muted-foreground">Travellers</dt>
              <dd>{client.travellers}</dd>
              <dt className="text-muted-foreground">Hotel</dt>
              <dd>{client.hotel || "—"}</dd>
              <dt className="text-muted-foreground">Departure</dt>
              <dd>{client.departureCity || "—"}</dd>
              <dt className="text-muted-foreground">Payment</dt>
              <dd>
                <StatusBadge tone={client.paymentStatus === "Paid" ? "success" : "warning"}>
                  {client.paymentStatus}
                </StatusBadge>
              </dd>
              <dt className="text-muted-foreground">Remaining</dt>
              <dd>{formatINR(client.remainingAmount)}</dd>
            </dl>
            <div className="mt-5 flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setPrinting(client)}>
                <Printer className="size-4" />
                Print details
              </Button>
              <Button onClick={() => void downloadPdf(client)}>
                <Download className="size-4" />
                Download PDF
              </Button>
            </div>
          </Panel>
        ) : null}
      </div>
      {editing ? (
        <ConfirmedClientEditor
          initial={editing === "new" ? null : editing}
          packages={packages.items}
          destinations={destinations.items}
          usingApi={clientsCatalog.usingApi}
          onSubmit={async (record) => {
            if (editing !== "new" && editing) await clientsCatalog.update(record);
            else await clientsCatalog.create(record);
          }}
          onClose={() => setEditing(null)}
        />
      ) : null}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete ${deleting?.fullName ?? "confirmed client"}?`}
        description={
          clientsCatalog.usingApi
            ? "This removes the confirmed-tour record from the Dream Planet API. Sales and payment records remain unchanged."
            : "This removes the confirmed-tour record. Sales and payment records remain unchanged."
        }
        confirmLabel="Delete client"
        onConfirm={() => {
          if (!deleting) return;
          const target = deleting;
          setDeleting(null);
          void clientsCatalog.remove(target.id).catch((error) => {
            toast.error(`Couldn't delete ${target.fullName || "confirmed client"}`, {
              description: errorMessage(error),
            });
          });
        }}
      />
      {printing ? <TourPrintPortal client={printing} onClose={() => setPrinting(null)} /> : null}
    </div>
  );
}

function ConfirmedClientEditor({
  initial,
  packages,
  destinations,
  usingApi,
  onSubmit,
  onClose,
}: {
  initial: ConfirmedClient | null;
  packages: TravelPackage[];
  destinations: Destination[];
  usingApi: boolean;
  onSubmit: (record: ConfirmedClient) => Promise<void>;
  onClose: () => void;
}) {
  const [record, setRecord] = useState<ConfirmedClient>(
    initial ?? {
      id: "",
      fullName: "",
      phone: "",
      email: "",
      address: "",
      travellers: 1,
      emergencyContact: "",
      packageId: "",
      packageName: "",
      destination: "",
      departureCity: "",
      startDate: "",
      endDate: "",
      days: 1,
      nights: 0,
      hotel: "",
      transport: "",
      pickup: "",
      inclusions: "",
      exclusions: "",
      specialInstructions: "",
      notes: "",
      totalAmount: 0,
      advanceReceived: 0,
      remainingAmount: 0,
      paymentStatus: "Pending",
      documents: [],
    },
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  // The API stores the package slug only. Demo records matched by title resolve to the same slug.
  const packageId =
    record.packageId || packages.find((p) => p.title === record.packageName)?.id || "";
  const selectedPackage = packages.find((p) => p.id === packageId || p.slug === packageId);
  // Destination follows the chosen package, exactly as the packages catalog defines it.
  const destinationName = selectedPackage
    ? (destinations.find(
        (d) => d.id === selectedPackage.destinationId || d.slug === selectedPackage.destinationId,
      )?.name ?? selectedPackage.destinationId)
    : record.destination;
  const missingPackage = packageId.length > 0 && !selectedPackage;
  // The server derives both from the two amounts, so they are shown here but never sent.
  const remainingAmount = Math.max(0, Number(record.totalAmount) - Number(record.advanceReceived));
  const paymentStatus =
    remainingAmount === 0
      ? "Paid"
      : Number(record.advanceReceived) > 0
        ? "Partially Paid"
        : "Pending";
  const patch = (value: Partial<ConfirmedClient>) =>
    setRecord((current) => ({ ...current, ...value }));
  const save = async () => {
    if (!record.fullName.trim() || !record.phone.trim()) {
      setError("Customer name and contact number are required.");
      return;
    }
    if (!packageId) {
      setError("Choose the package this booking is for.");
      return;
    }
    if (!record.startDate || !record.endDate) {
      setError("Start date and end date are required.");
      return;
    }
    if (record.endDate < record.startDate) {
      setError("End date cannot be before the start date.");
      return;
    }
    if (Number(record.advanceReceived) > Number(record.totalAmount)) {
      setError("Advance received cannot exceed the total tour amount.");
      return;
    }
    setError("");
    setSaving(true);
    try {
      // Remaining balance and payment status are derived by the API, so they are never sent.
      await onSubmit({
        ...record,
        packageId,
        packageName: selectedPackage?.title ?? packageId,
        destination: destinationName,
      });
      onClose();
    } catch (caught) {
      const parsed = fieldErrors(caught, [
        "fullName",
        "phone",
        "email",
        "address",
        "travellers",
        "emergencyContact",
        "packageId",
        "departureCity",
        "startDate",
        "endDate",
        "days",
        "nights",
        "hotel",
        "transport",
        "pickup",
        "inclusions",
        "exclusions",
        "specialInstructions",
        "notes",
        "totalAmount",
        "advanceReceived",
      ]);
      setError(parsed.form ?? (Object.values(parsed.fields).join(" ") || errorMessage(caught)));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{initial ? "Edit confirmed client" : "Add confirmed client"}</DialogTitle>
          <DialogDescription>
            Customer, tour and payment details. Fields marked * are required.
            {usingApi ? " Remaining balance and payment status are calculated by the server." : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Full name" required>
            <Input value={record.fullName} onChange={(e) => patch({ fullName: e.target.value })} />
          </Field>
          <Field label="Mobile number" required>
            <Input value={record.phone} onChange={(e) => patch({ phone: e.target.value })} />
          </Field>
          <Field label="Email">
            <Input
              type="email"
              value={record.email}
              onChange={(e) => patch({ email: e.target.value })}
            />
          </Field>
          <Field
            label="Package"
            required
            hint={
              packages.length === 0
                ? "No packages are available yet. Add a package first."
                : undefined
            }
          >
            <Select value={packageId} onValueChange={(value) => patch({ packageId: value })}>
              <SelectTrigger>
                <SelectValue placeholder="Select package" />
              </SelectTrigger>
              <SelectContent>
                {missingPackage ? (
                  <SelectItem value={packageId}>
                    {packageId} (not in the package catalog)
                  </SelectItem>
                ) : null}
                {packages.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Destination" hint="Taken from the selected package.">
            <Input value={destinationName} readOnly />
          </Field>
          <Field label="Departure city">
            <Input
              value={record.departureCity}
              onChange={(e) => patch({ departureCity: e.target.value })}
            />
          </Field>
          <Field label="Start date" required>
            <Input
              type="date"
              value={record.startDate}
              onChange={(e) => patch({ startDate: e.target.value })}
            />
          </Field>
          <Field label="End date" required>
            <Input
              type="date"
              value={record.endDate}
              onChange={(e) => patch({ endDate: e.target.value })}
            />
          </Field>
          <Field label="Travellers">
            <Input
              type="number"
              min="1"
              value={record.travellers}
              onChange={(e) => patch({ travellers: Number(e.target.value) })}
            />
          </Field>
          <Field label="Days">
            <Input
              type="number"
              min="1"
              value={record.days}
              onChange={(e) => patch({ days: Number(e.target.value) })}
            />
          </Field>
          <Field label="Nights">
            <Input
              type="number"
              min="0"
              value={record.nights}
              onChange={(e) => patch({ nights: Number(e.target.value) })}
            />
          </Field>
          <Field label="Hotel">
            <Input value={record.hotel} onChange={(e) => patch({ hotel: e.target.value })} />
          </Field>
          <Field label="Transport">
            <Input
              value={record.transport}
              onChange={(e) => patch({ transport: e.target.value })}
            />
          </Field>
          <Field label="Pickup">
            <Input value={record.pickup} onChange={(e) => patch({ pickup: e.target.value })} />
          </Field>
          <Field label="Total tour amount">
            <Input
              type="number"
              min="0"
              value={record.totalAmount}
              onChange={(e) => patch({ totalAmount: Number(e.target.value) })}
            />
          </Field>
          <Field label="Advance received">
            <Input
              type="number"
              min="0"
              value={record.advanceReceived}
              onChange={(e) => patch({ advanceReceived: Number(e.target.value) })}
            />
          </Field>
          <Field label="Address" className="lg:col-span-3">
            <Input value={record.address} onChange={(e) => patch({ address: e.target.value })} />
          </Field>
          <Field label="Inclusions" className="lg:col-span-1">
            <Textarea
              value={record.inclusions}
              onChange={(e) => patch({ inclusions: e.target.value })}
            />
          </Field>
          <Field label="Exclusions" className="lg:col-span-1">
            <Textarea
              value={record.exclusions}
              onChange={(e) => patch({ exclusions: e.target.value })}
            />
          </Field>
          <Field label="Special instructions" className="lg:col-span-1">
            <Textarea
              value={record.specialInstructions}
              onChange={(e) => patch({ specialInstructions: e.target.value })}
            />
          </Field>
        </div>
        <p className="text-sm text-muted-foreground">
          Remaining balance{" "}
          <span className="font-medium text-foreground">{formatINR(remainingAmount)}</span>
          {" · "}Payment status <span className="font-medium text-foreground">{paymentStatus}</span>
        </p>
        {error ? (
          <p role="alert" className="text-sm font-medium text-destructive">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={saving}>
            {saving ? "Saving…" : initial ? "Save client" : "Add client"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
export function WebsiteVisitorsPage() {
  const db = useDb();
  const [query, setQuery] = useState("");
  const chart = [
    { day: "Mon", visitors: 128, pageViews: 214 },
    { day: "Tue", visitors: 142, pageViews: 248 },
    { day: "Wed", visitors: 119, pageViews: 196 },
    { day: "Thu", visitors: 176, pageViews: 301 },
    { day: "Fri", visitors: 204, pageViews: 355 },
    { day: "Sat", visitors: 231, pageViews: 402 },
    { day: "Sun", visitors: 188, pageViews: 319 },
  ];
  const users = db.enquiries
    .map((e) => ({ name: e.name, email: e.email, status: e.status }))
    .filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(query.toLowerCase()));
  return (
    <div>
      <PageHeader
        title="Website Visitors & Users"
        description="Demo analytics only. Public-site tracking is not connected."
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {[
          ["Total visitors", "1,188"],
          ["Unique visitors", "864"],
          ["Page views", "2,035"],
          ["Logged-in users", "48"],
          ["New / returning", "68% / 32%"],
        ].map(([label, value]) => (
          <Panel key={label}>
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="mt-2 text-2xl font-semibold">{value}</p>
          </Panel>
        ))}
      </div>
      <div className="mt-5">
        <Panel
          title="Daily activity"
          description="Demonstration data — awaiting website analytics API"
        >
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chart}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="day" />
                <YAxis />
                <ChartTooltip />
                <Line type="monotone" dataKey="visitors" stroke="#f97316" strokeWidth={3} />
                <Line type="monotone" dataKey="pageViews" stroke="#64748b" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>
      <div className="mt-5">
        <SearchInput value={query} onChange={setQuery} placeholder="Search logged-in users" />
      </div>
      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Panel title="Logged-in users" description="Registered visitor activity">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>User</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((u) => (
                <TableRow key={u.email}>
                  <TableCell className="font-medium">
                    {u.name}
                    <p className="text-xs text-muted-foreground">{u.email}</p>
                  </TableCell>
                  <TableCell>
                    <StatusBadge tone="success">{u.status}</StatusBadge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Panel>
        <Panel title="Popular destinations & packages" description="Sample data from CRM records">
          <ul className="space-y-3">
            {db.packages.slice(0, 5).map((p) => (
              <li key={p.id} className="flex items-center justify-between text-sm">
                <span>{p.title}</span>
                <span className="font-semibold tabular-nums">{p.popularity} views</span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}

export function ReportsPage() {
  const [range, setRange] = useState("This Month");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const db = useDb();
  const now = new Date();
  const inRange = (date: string) => {
    if (!date) return true;
    const d = new Date(`${date.slice(0, 10)}T00:00:00`);
    if (range === "Today") return d.toISOString().slice(0, 10) === now.toISOString().slice(0, 10);
    if (range === "Yesterday") {
      const yesterday = new Date(now);
      yesterday.setDate(now.getDate() - 1);
      return d.toISOString().slice(0, 10) === yesterday.toISOString().slice(0, 10);
    }
    if (range === "This Month")
      return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
    if (range === "Last Month") {
      const last = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      return d.getFullYear() === last.getFullYear() && d.getMonth() === last.getMonth();
    }
    if (range === "This Year") return d.getFullYear() === now.getFullYear();
    if (range === "This Week") {
      const start = new Date(now);
      start.setDate(now.getDate() - now.getDay());
      const end = new Date(start);
      end.setDate(start.getDate() + 7);
      return d >= start && d < end;
    }
    if (range === "Custom" && (customStart || customEnd)) {
      return (
        (!customStart || d >= new Date(`${customStart}T00:00:00`)) &&
        (!customEnd || d <= new Date(`${customEnd}T23:59:59`))
      );
    }
    return true;
  };
  const sales = db.sales.filter((s) => inRange(s.saleDate));
  const payments = db.payments.filter((p) => inRange(p.paymentDate));
  const enquiries = db.enquiries.filter((e) => inRange(e.submittedAt));
  const chart = useMemo(() => {
    const buckets = new Map<string, { sales: number; received: number }>();
    sales.forEach((sale) => {
      const key = sale.saleDate.slice(0, 7);
      const bucket = buckets.get(key) ?? { sales: 0, received: 0 };
      bucket.sales += sale.saleAmount;
      buckets.set(key, bucket);
    });
    payments.forEach((payment) => {
      const key = payment.paymentDate.slice(0, 7);
      const bucket = buckets.get(key) ?? { sales: 0, received: 0 };
      bucket.received += payment.amountPaid;
      buckets.set(key, bucket);
    });
    return [...buckets.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => ({ name: key, ...value }));
  }, [sales, payments]);
  const exportCsv = () => {
    const rows = [
      ["Metric", "Value"],
      ["Total sales", String(sales.reduce((n, s) => n + s.saleAmount, 0))],
      ["Payments received", String(payments.reduce((n, p) => n + p.amountPaid, 0))],
      ["Confirmed clients", String(db.confirmedClients.length)],
      ["New enquiries", String(enquiries.filter((e) => e.status === "New").length)],
    ];
    const blob = new Blob(
      [
        rows
          .map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(","))
          .join("\n"),
      ],
      { type: "text/csv;charset=utf-8" },
    );
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `dream-planet-report-${range.toLowerCase().replaceAll(" ", "-")}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
    toast.success("CSV exported", { description: "The selected report range was included." });
  };
  return (
    <div>
      <PageHeader
        title="Reports"
        description="Generate business reports for a selected date range."
      >
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => window.print()}>
            <Printer className="size-4" />
            Print
          </Button>
          <Button variant="outline" onClick={exportCsv}>
            <Download className="size-4" />
            Export CSV
          </Button>
        </div>
      </PageHeader>
      <div className="mb-5 flex flex-wrap gap-2">
        {["Today", "Yesterday", "This Week", "This Month", "Last Month", "This Year", "Custom"].map(
          (r) => (
            <Button
              key={r}
              variant={range === r ? "default" : "outline"}
              size="sm"
              onClick={() => setRange(r)}
            >
              {r}
            </Button>
          ),
        )}
      </div>
      {range === "Custom" ? (
        <div className="mb-5 flex flex-wrap gap-2">
          <Field label="Start date">
            <Input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
            />
          </Field>
          <Field label="End date">
            <Input type="date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} />
          </Field>
        </div>
      ) : null}
      <p className="mb-3 text-xs text-muted-foreground">
        Selected range: {range} · demonstration reporting data
      </p>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Total sales", formatINR(sales.reduce((n, s) => n + s.saleAmount, 0))],
          ["Payments received", formatINR(payments.reduce((n, p) => n + p.amountPaid, 0))],
          ["Confirmed clients", String((db.confirmedClients ?? []).length)],
          ["New enquiries", String(enquiries.filter((e) => e.status === "New").length)],
        ].map(([label, value]) => (
          <Panel key={label}>
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="mt-2 text-2xl font-semibold">{value}</p>
          </Panel>
        ))}
      </div>
      <div className="mt-5">
        <Panel title="Sales and collection trend" description={`Updated for ${range}`}>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chart}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" />
                <YAxis />
                <ChartTooltip />
                <Bar dataKey="sales" fill="#1e293b" radius={[4, 4, 0, 0]} />
                <Bar dataKey="received" fill="#f97316" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>
    </div>
  );
}

export function SimpleModulePage({
  title,
  description,
  items,
  icon,
}: {
  title: string;
  description: string;
  items: string[];
  icon: "file" | "chart";
}) {
  return (
    <div>
      <PageHeader title={title} description={description} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((item) => (
          <Panel key={item}>
            {icon === "file" ? (
              <FileText className="size-5 text-primary" />
            ) : (
              <BarChart3 className="size-5 text-primary" />
            )}
            <p className="mt-3 font-semibold">{item}</p>
            <p className="mt-1 text-xs text-muted-foreground">Manage this section from the CRM.</p>
          </Panel>
        ))}
      </div>
    </div>
  );
}

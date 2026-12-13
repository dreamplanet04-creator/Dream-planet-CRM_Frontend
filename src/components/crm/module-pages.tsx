import { useMemo, useState } from "react";
import { BarChart3, Download, ExternalLink, FileText, Grid2X2, Image as ImageIcon, List, Plus, Printer, Search, Upload } from "lucide-react";
import { toast } from "sonner";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip as ChartTooltip, XAxis, YAxis } from "recharts";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDialog, Field, PageHeader, Panel, SearchInput, StatusBadge } from "./ui";
import { formatINR } from "@/lib/crm/format";
import { uid } from "@/lib/crm/format";
import { crmHead } from "@/lib/crm/head";
import { saveDb, useDb } from "@/lib/crm/store";
import type { ConfirmedClient, PaymentRecord, SaleRecord, TravelPackage } from "@/lib/crm/types";
import { createSeed } from "@/lib/crm/seed";

export const moduleHead = (title: string, description: string) => crmHead(title, description);

export function WebsiteContentPage() {
  const db = useDb();
  const [active, setActive] = useState(db.pages.find((p) => p.kind === "page")?.id ?? db.pages[0]?.id);
  const page = db.pages.find((p) => p.id === active);
  const [draft, setDraft] = useState<Record<string, string | string[]>>({});
  const getField = (key: string, fallback: string | string[]) => draft[key] ?? fallback;
  const savePage = () => {
    if (!page) return;
    saveDb((s) => ({
      ...s,
      pages: s.pages.map((p) => p.id !== page.id ? p : {
        ...p,
        updatedAt: new Date().toISOString(),
        sections: p.sections.map((section) => ({
          ...section,
          fields: section.fields.map((field) => {
            if (field.type === "items" || field.type === "images" || field.type === "destinations" || field.type === "packages") return field;
            const key = `${section.id}.${field.key}`;
            return { ...field, value: getField(key, field.value) as string };
          }),
        })),
      }),
    }), "Website page saved");
    setDraft({});
  };
  const restorePage = () => {
    if (!page) return;
    const original = createSeed().pages.find((p) => p.id === page.id);
    if (!original) return;
    saveDb((s) => ({ ...s, pages: s.pages.map((p) => p.id === page.id ? original : p) }), "Default demo content restored");
    setDraft({});
  };
  return (
    <div>
      <PageHeader title="Website Content" description="Edit the fixed website sections. Layout and section order are managed by the site, not here." />
      <div className="grid gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
        <Panel title="Website pages" bodyClassName="p-2">
          <div className="space-y-1">
            {db.pages.filter((p) => p.kind === "page").map((p) => (
              <button key={p.id} onClick={() => setActive(p.id)} className={`w-full rounded-lg px-3 py-2 text-left text-sm ${active === p.id ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>
                {p.name}
              </button>
            ))}
          </div>
        </Panel>
        {page ? (
          <Panel title={page.name} description={page.path}>
            <div className="space-y-5">
              {page.sections.map((section) => (
                <fieldset key={section.id} className="rounded-lg border border-border p-4">
                  <legend className="px-2 text-sm font-semibold">{section.name}</legend>
                  <div className="grid gap-3 md:grid-cols-2">
                    {section.fields.filter((f) => f.type !== "items" && f.type !== "images" && f.type !== "destinations" && f.type !== "packages").map((field) => (
                      <label key={field.key} className="space-y-1.5 text-xs font-semibold">
                        {field.label}
                        {field.type === "textarea" ? (
                          <textarea className="min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-normal" value={String(getField(`${section.id}.${field.key}`, field.value))} onChange={(e) => setDraft((d) => ({ ...d, [`${section.id}.${field.key}`]: e.target.value }))} />
                        ) : (
                          <Input value={String(getField(`${section.id}.${field.key}`, field.value))} onChange={(e) => setDraft((d) => ({ ...d, [`${section.id}.${field.key}`]: e.target.value }))} />
                        )}
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))}
              <div className="flex justify-end">
                <Button variant="outline" onClick={restorePage}>Restore default</Button>
                <Button onClick={savePage}>Save page</Button>
              </div>
            </div>
          </Panel>
        ) : <Panel><div className="py-12 text-center text-sm text-muted-foreground">Select a page to edit.</div></Panel>}
      </div>
    </div>
  );
}

export function MediaLibraryPage() {
  const db = useDb();
  const [view, setView] = useState<"grid" | "list">("grid");
  const [query, setQuery] = useState("");
  const [folder, setFolder] = useState("all");
  const [deleting, setDeleting] = useState<any | null>(null);
  const items = db.media.filter((m) => m.name.toLowerCase().includes(query.toLowerCase()));
  const filtered = items.filter((m) => folder === "all" || m.folder === folder);
  const upload = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Choose an image file");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Image is larger than 2 MB", { description: "Use a smaller demo image to keep browser storage reliable." });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result ?? "");
      if (!saveDb((s) => ({
        ...s,
        media: [...s.media, {
          id: uid("media"), name: file.name, url, format: (file.type.split("/")[1] ?? "IMAGE").toUpperCase(),
          folder: "demo uploads", addedAt: new Date().toISOString(),
        }],
      }), "Demo image added")) return;
    };
    reader.readAsDataURL(file);
  };
  return (
    <div>
      <PageHeader title="Media Library" description="Browse demo media records. Uploads are saved locally until an R2 integration is configured.">
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-input px-3 py-2 text-sm font-medium hover:bg-accent">
          <Upload className="size-4" />
          Upload local image
          <input type="file" accept="image/*" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
        </label>
      </PageHeader>
      <div className="mb-4 flex items-center gap-2">
        <SearchInput value={query} onChange={setQuery} placeholder="Search media" />
        <Select value={folder} onValueChange={setFolder}><SelectTrigger aria-label="Media folder" className="w-44"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All folders</SelectItem>{[...new Set(db.media.map((m) => m.folder))].map((f) => <SelectItem key={f} value={f}>{f}</SelectItem>)}</SelectContent></Select>
        <div className="ml-auto flex rounded-md border border-border p-1">
          <Button variant={view === "grid" ? "secondary" : "ghost"} size="icon" onClick={() => setView("grid")} aria-label="Grid view"><Grid2X2 className="size-4" /></Button>
          <Button variant={view === "list" ? "secondary" : "ghost"} size="icon" onClick={() => setView("list")} aria-label="List view"><List className="size-4" /></Button>
        </div>
      </div>
      {view === "grid" ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((m) => (
            <article key={m.id} className="overflow-hidden rounded-xl border border-border bg-card">
              {m.url ? <img src={m.url} alt="" className="h-40 w-full object-cover" /> : <div className="flex h-40 items-center justify-center bg-muted"><ImageIcon /></div>}
              <div className="p-3"><p className="truncate text-sm font-semibold">{m.name}</p><p className="mt-1 text-xs text-muted-foreground">{m.format} · {m.folder}</p><Button variant="ghost" size="sm" className="mt-2 px-0 text-destructive" onClick={() => setDeleting(m)}>Delete</Button></div>
            </article>
          ))}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <Table><TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Format</TableHead><TableHead>Folder</TableHead><TableHead>Actions</TableHead></TableRow></TableHeader><TableBody>{filtered.map((m) => <TableRow key={m.id}><TableCell className="font-medium">{m.name}</TableCell><TableCell>{m.format}</TableCell><TableCell>{m.folder}</TableCell><TableCell><Button variant="ghost" size="sm" className="text-destructive" onClick={() => setDeleting(m)}>Delete</Button></TableCell></TableRow>)}</TableBody></Table>
        </div>
      )}
      <p className="mt-4 text-xs text-muted-foreground">Local demo storage only; no Cloudflare R2 integration is configured.</p>
      <ConfirmDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)} title={`Delete ${deleting?.name ?? "media"}?`} description="This removes the local demo media record." confirmLabel="Delete media" onConfirm={() => {
        if (!deleting) return;
        saveDb((s) => ({ ...s, media: s.media.filter((m) => m.id !== deleting.id) }), "Media deleted");
        setDeleting(null);
      }} />
    </div>
  );
}

export function FormSettingsPage() {
  const db = useDb();
  const [active, setActive] = useState(db.forms[0]?.id);
  const form = db.forms.find((f) => f.id === active);
  const [draft, setDraft] = useState<any>(null);
  const current = draft?.id === active ? draft : form;
  const patchField = (key: string, patch: Record<string, unknown>) => setDraft({
    ...(draft?.id === active ? draft : form),
    fields: (draft?.id === active ? draft.fields : form?.fields ?? []).map((field: any) =>
      field.key === key ? { ...field, ...patch } : field),
  });
  const save = () => {
    if (!current) return;
    saveDb((s) => ({ ...s, forms: s.forms.map((f) => f.id === current.id ? current : f) }), "Form settings saved");
    setDraft(null);
  };
  const restore = () => {
    const original = createSeed().forms.find((f) => f.id === active);
    if (!original) return;
    saveDb((s) => ({ ...s, forms: s.forms.map((f) => f.id === original.id ? original : f) }), "Form defaults restored");
    setDraft(null);
  };
  return (
    <div>
      <PageHeader title="Form Settings" description="Configure the fixed fields and submission settings used by each website form." />
      <div className="grid gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
        <Panel title="Forms" bodyClassName="p-2">
          {db.forms.map((f) => <button key={f.id} onClick={() => setActive(f.id)} className={`mb-1 w-full rounded-lg px-3 py-2 text-left text-sm ${active === f.id ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>{f.name}</button>)}
        </Panel>
        {current ? <Panel title={current.name} description={current.usedOn}>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="space-y-1 text-xs font-semibold">Heading<Input value={current.heading} onChange={(e) => setDraft({ ...current, heading: e.target.value })} /></label>
            <label className="space-y-1 text-xs font-semibold">Submit label<Input value={current.submitLabel} onChange={(e) => setDraft({ ...current, submitLabel: e.target.value })} /></label>
            <label className="space-y-1 text-xs font-semibold md:col-span-2">Success message<Input value={current.successMessage} onChange={(e) => setDraft({ ...current, successMessage: e.target.value })} /></label>
          </div>
          <div className="mt-5 overflow-hidden rounded-lg border border-border">
            <Table><TableHeader><TableRow><TableHead>Field</TableHead><TableHead>Label</TableHead><TableHead>Placeholder</TableHead><TableHead>Required</TableHead></TableRow></TableHeader><TableBody>{current.fields.map((f: any) => <TableRow key={f.key}><TableCell>{f.key}</TableCell><TableCell><Input value={f.label} onChange={(e) => patchField(f.key, { label: e.target.value })} /></TableCell><TableCell><Input value={f.placeholder} onChange={(e) => patchField(f.key, { placeholder: e.target.value })} /></TableCell><TableCell><input type="checkbox" checked={f.required} onChange={(e) => patchField(f.key, { required: e.target.checked })} /></TableCell></TableRow>)}</TableBody></Table>
          </div>
          <div className="mt-5 flex justify-end gap-2"><Button variant="outline" onClick={restore}>Restore defaults</Button><Button onClick={save}>Save settings</Button></div>
        </Panel> : null}
      </div>
    </div>
  );
}

export function SalesPage() {
  const db = useDb();
  const sales = db.sales ?? [];
  const [query, setQuery] = useState("");
  const [month, setMonth] = useState("all");
  const [packageFilter, setPackageFilter] = useState("all");
  const [editing, setEditing] = useState<SaleRecord | "new" | null>(null);
  const [deleting, setDeleting] = useState<SaleRecord | null>(null);
  const filtered = sales.filter((s) =>
    `${s.customerName} ${s.packageName} ${s.destination}`.toLowerCase().includes(query.toLowerCase()) &&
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
    return [...buckets.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, revenue]) => ({
      month: new Date(`${key}-01T00:00:00`).toLocaleDateString("en-IN", { month: "short" }),
      revenue,
    }));
  }, [filtered]);
  const packages = [...new Set(sales.map((s) => s.packageName))];
  return (
    <div>
      <PageHeader title="Sales" description="Manage manual sales records and booking revenue. Demo records are clearly separated from live customer data.">
        <Button onClick={() => setEditing("new")}><Plus className="size-4" />Add sale</Button>
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput value={query} onChange={setQuery} placeholder="Search sales" />
        <Select value={month} onValueChange={setMonth}>
          <SelectTrigger aria-label="Sales month" className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">All months</SelectItem>{["01","02","03","04","05","06","07","08","09","10","11","12"].map((m) => <SelectItem key={m} value={m}>{new Date(`2026-${m}-01`).toLocaleDateString("en-IN",{month:"long"})}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={packageFilter} onValueChange={setPackageFilter}>
          <SelectTrigger aria-label="Package" className="w-52"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">All packages</SelectItem>{packages.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Total sales", formatINR(total), "Selected records"],
          ["Bookings", String(filtered.length), "Sales records"],
          ["Advance received", formatINR(received), "Payments collected"],
          ["Average sale", formatINR(filtered.length ? Math.round(total / filtered.length) : 0), "Per booking"],
        ].map(([label, value, note]) => <Panel key={label}><p className="text-xs font-medium text-muted-foreground">{label}</p><p className="mt-2 text-2xl font-semibold">{value}</p><p className="mt-1 text-xs text-muted-foreground">{note}</p></Panel>)}
      </div>
      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Panel title="Monthly revenue" description="Revenue chart for the displayed sales records">
          <div className="h-64"><ResponsiveContainer width="100%" height="100%"><BarChart data={chart}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="month" /><YAxis /><ChartTooltip /><Bar dataKey="revenue" fill="#f97316" radius={[4,4,0,0]} /></BarChart></ResponsiveContainer></div>
        </Panel>
        <Panel title="Revenue trend" description="Revenue comparison by month">
          <div className="h-64"><ResponsiveContainer width="100%" height="100%"><LineChart data={chart}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="month" /><YAxis /><ChartTooltip /><Line type="monotone" dataKey="revenue" stroke="#f97316" strokeWidth={3} /></LineChart></ResponsiveContainer></div>
        </Panel>
      </div>
      <div className="mt-3 overflow-hidden rounded-xl border border-border bg-card">
        <Table><TableHeader><TableRow><TableHead>Customer</TableHead><TableHead>Package</TableHead><TableHead>Travel date</TableHead><TableHead>Amount</TableHead><TableHead>Status</TableHead><TableHead className="w-24">Actions</TableHead></TableRow></TableHeader><TableBody>{filtered.map((s) => <TableRow key={s.id}><TableCell className="font-medium">{s.customerName}<p className="text-xs text-muted-foreground">{s.phone}</p></TableCell><TableCell>{s.packageName}<p className="text-xs text-muted-foreground">{s.destination}</p></TableCell><TableCell>{s.travelDate}</TableCell><TableCell>{formatINR(s.saleAmount)}</TableCell><TableCell><StatusBadge tone={s.paymentStatus === "Paid" ? "success" : "warning"}>{s.paymentStatus}</StatusBadge></TableCell><TableCell><div className="flex gap-1"><Button variant="ghost" size="sm" onClick={() => setEditing(s)}>Edit</Button><Button variant="ghost" size="sm" className="text-destructive" onClick={() => setDeleting(s)}>Delete</Button></div></TableCell></TableRow>)}</TableBody></Table>
      </div>
      {editing ? <SaleEditor initial={editing === "new" ? null : editing} packages={db.packages} onClose={() => setEditing(null)} /> : null}
      <ConfirmDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)} title={`Delete ${deleting?.customerName ?? "sale"}?`} description="This demo sale will be removed and dashboard totals will update." confirmLabel="Delete sale" onConfirm={() => {
        if (!deleting) return;
        saveDb((s) => ({ ...s, sales: s.sales.filter((x) => x.id !== deleting.id) }), "Sale deleted");
        setDeleting(null);
      }} />
    </div>
  );
}

function SaleEditor({ initial, packages, onClose }: { initial: SaleRecord | null; packages: TravelPackage[]; onClose: () => void }) {
  const [record, setRecord] = useState<SaleRecord>(initial ?? {
    id: "", customerName: "", phone: "", packageName: "", destination: "",
    travelDate: "", travellers: 1, saleAmount: 0, advanceAmount: 0,
    remainingAmount: 0, saleDate: new Date().toISOString().slice(0, 10),
    source: "", notes: "", paymentStatus: "Pending",
  });
  const [error, setError] = useState("");
  const patch = (value: Partial<SaleRecord>) => setRecord((current) => {
    const next = { ...current, ...value };
    next.remainingAmount = Math.max(0, Number(next.saleAmount) - Number(next.advanceAmount));
    next.paymentStatus = next.remainingAmount === 0 ? "Paid" : next.advanceAmount > 0 ? "Partially Paid" : "Pending";
    return next;
  });
  const save = () => {
    if (!record.customerName.trim() || !record.packageName.trim() || record.saleAmount <= 0 || !record.travelDate) {
      setError("Customer, package, travel date, and sale amount are required.");
      return;
    }
    const next = { ...record, id: record.id || uid("sale"), remainingAmount: Math.max(0, record.saleAmount - record.advanceAmount) };
    saveDb((s) => ({
      ...s,
      sales: initial ? s.sales.map((x) => x.id === next.id ? next : x) : [...s.sales, next],
    }), initial ? "Sale updated" : "Sale added");
    onClose();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>{initial ? "Edit sale" : "Add sale"}</DialogTitle><DialogDescription>Fields marked * are required.</DialogDescription></DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Customer name" required><Input value={record.customerName} onChange={(e) => patch({ customerName: e.target.value })} /></Field>
          <Field label="Contact number" required><Input value={record.phone} onChange={(e) => patch({ phone: e.target.value })} /></Field>
          <Field label="Package" required>
            <Select value={record.packageName} onValueChange={(value) => {
              const pkg = packages.find((p) => p.title === value);
              patch({ packageName: value, destination: pkg ? dbDestinationName(packages, pkg.destinationId) : record.destination });
            }}><SelectTrigger><SelectValue placeholder="Select package" /></SelectTrigger><SelectContent>{packages.map((p) => <SelectItem key={p.id} value={p.title}>{p.title}</SelectItem>)}</SelectContent></Select>
          </Field>
          <Field label="Destination"><Input value={record.destination} onChange={(e) => patch({ destination: e.target.value })} /></Field>
          <Field label="Travel date" required><Input type="date" value={record.travelDate} onChange={(e) => patch({ travelDate: e.target.value })} /></Field>
          <Field label="Travellers"><Input type="number" min="1" value={record.travellers} onChange={(e) => patch({ travellers: Number(e.target.value) })} /></Field>
          <Field label="Sale amount" required><Input type="number" min="0" value={record.saleAmount} onChange={(e) => patch({ saleAmount: Number(e.target.value) })} /></Field>
          <Field label="Advance received"><Input type="number" min="0" value={record.advanceAmount} onChange={(e) => patch({ advanceAmount: Number(e.target.value) })} /></Field>
          <Field label="Sale date"><Input type="date" value={record.saleDate} onChange={(e) => patch({ saleDate: e.target.value })} /></Field>
          <Field label="Sales source"><Input value={record.source} onChange={(e) => patch({ source: e.target.value })} /></Field>
          <Field label="Notes" className="sm:col-span-2"><Textarea value={record.notes} onChange={(e) => patch({ notes: e.target.value })} /></Field>
        </div>
        {error ? <p role="alert" className="text-sm font-medium text-destructive">{error}</p> : null}
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={save}>{initial ? "Save changes" : "Add sale"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function dbDestinationName(packages: TravelPackage[], destinationId: string) {
  return packages.find((p) => p.destinationId === destinationId)?.destinationId ?? destinationId;
}

export function PaymentsPage() {
  const db = useDb();
  const payments = db.payments ?? [];
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [editing, setEditing] = useState<any>(null);
  const [deleting, setDeleting] = useState<any>(null);
  const filtered = payments.filter((p) =>
    `${p.customerName} ${p.packageName}`.toLowerCase().includes(query.toLowerCase()) &&
    (statusFilter === "all" || p.status === statusFilter),
  );
  const received = filtered.reduce((n, p) => n + p.amountPaid, 0);
  const outstanding = filtered.reduce((n, p) => n + p.remainingAmount, 0);
  return (
    <div>
      <PageHeader title="Payments" description="Track received payments and outstanding booking balances.">
        <Button onClick={() => setEditing("new")}><Plus className="size-4" />Add payment</Button>
      </PageHeader>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Payments received", formatINR(received), "Recorded in selected records"],
          ["Outstanding", formatINR(outstanding), "Remaining customer balances"],
          ["Pending", String(filtered.filter((p) => p.status === "Pending").length), "Awaiting payment"],
          ["Overdue", String(filtered.filter((p) => p.status === "Overdue").length), "Needs follow-up"],
        ].map(([label, value, note]) => <Panel key={label}><p className="text-xs font-medium text-muted-foreground">{label}</p><p className="mt-2 text-2xl font-semibold">{value}</p><p className="mt-1 text-xs text-muted-foreground">{note}</p></Panel>)}
      </div>
      <div className="mt-5 flex flex-wrap gap-2"><SearchInput value={query} onChange={setQuery} placeholder="Search payments" /><Select value={statusFilter} onValueChange={setStatusFilter}><SelectTrigger aria-label="Payment status" className="w-44"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem>{["Pending","Partially Paid","Paid","Overdue","Refunded"].map((status) => <SelectItem key={status} value={status}>{status}</SelectItem>)}</SelectContent></Select></div>
      <div className="mt-3 overflow-hidden rounded-xl border border-border bg-card">
        <Table><TableHeader><TableRow><TableHead>Customer</TableHead><TableHead>Package</TableHead><TableHead>Paid</TableHead><TableHead>Remaining</TableHead><TableHead>Status</TableHead><TableHead>Actions</TableHead></TableRow></TableHeader><TableBody>{filtered.map((p) => <TableRow key={p.id}><TableCell className="font-medium">{p.customerName}<p className="text-xs text-muted-foreground">{p.phone}</p></TableCell><TableCell>{p.packageName}</TableCell><TableCell>{formatINR(p.amountPaid)}</TableCell><TableCell>{formatINR(p.remainingAmount)}</TableCell><TableCell><StatusBadge tone={p.status === "Paid" ? "success" : p.status === "Overdue" ? "danger" : "warning"}>{p.status}</StatusBadge></TableCell><TableCell><div className="flex gap-1"><Button variant="ghost" size="sm" onClick={() => setEditing(p)}>Edit</Button><Button variant="ghost" size="sm" className="text-destructive" onClick={() => setDeleting(p)}>Delete</Button></div></TableCell></TableRow>)}</TableBody></Table>
      </div>
      {editing ? <PaymentEditor initial={editing === "new" ? null : editing} onClose={() => setEditing(null)} /> : null}
      <ConfirmDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)} title={`Delete ${deleting?.customerName ?? "payment"}?`} description="This removes the payment record and recalculates no summary automatically." confirmLabel="Delete payment" onConfirm={() => {
        if (!deleting) return;
        saveDb((s) => ({
          ...s,
          payments: s.payments.filter((p) => p.id !== deleting.id),
          sales: s.sales.map((sale) => sale.phone === deleting.phone ? { ...sale, remainingAmount: Math.max(0, sale.saleAmount - (s.payments.find((p) => p.phone === sale.phone)?.amountPaid ?? 0)) } : sale),
          confirmedClients: s.confirmedClients.map((client) => client.phone === deleting.phone ? { ...client, remainingAmount: Math.max(0, client.totalAmount - (s.payments.find((p) => p.phone === client.phone)?.amountPaid ?? 0)), advanceReceived: s.payments.find((p) => p.phone === client.phone)?.amountPaid ?? 0 } : client),
        }), "Payment deleted");
        setDeleting(null);
      }} />
    </div>
  );
}

function PaymentEditor({ initial, onClose }: { initial: PaymentRecord | null; onClose: () => void }) {
  const [record, setRecord] = useState<PaymentRecord>(initial ?? {
    id: "", customerName: "", phone: "", packageName: "", totalAmount: 0, amountPaid: 0,
    remainingAmount: 0, paymentDate: new Date().toISOString().slice(0, 10),
    method: "Bank transfer", reference: "", status: "Pending", notes: "", history: [],
  });
  const [error, setError] = useState("");
  const patch = (value: Partial<PaymentRecord>) => setRecord((current) => {
    const next = { ...current, ...value };
    next.remainingAmount = Math.max(0, Number(next.totalAmount) - Number(next.amountPaid));
    next.status = next.remainingAmount === 0 ? "Paid" : next.amountPaid > 0 ? "Partially Paid" : "Pending";
    return next;
  });
  const save = () => {
    if (!record.customerName.trim() || !record.packageName.trim() || record.totalAmount <= 0) {
      setError("Customer, package, and total booking amount are required.");
      return;
    }
    if (record.amountPaid > record.totalAmount) {
      setError("Amount paid cannot exceed the total booking amount.");
      return;
    }
    const next: PaymentRecord = {
      ...record,
      id: record.id || uid("pay"),
      remainingAmount: Math.max(0, record.totalAmount - record.amountPaid),
      history: initial ? record.history : [
        ...record.history,
        { id: uid("pay-hist"), amount: record.amountPaid, date: record.paymentDate, method: record.method, reference: record.reference },
      ],
    };
    saveDb((s) => {
      const nextPayments = initial ? s.payments.map((p) => p.id === next.id ? next : p) : [...s.payments, next];
      return {
        ...s,
        payments: nextPayments,
        sales: s.sales.map((sale) => sale.phone === next.phone ? {
          ...sale, advanceAmount: next.amountPaid, remainingAmount: next.remainingAmount,
          paymentStatus: next.status,
        } : sale),
        confirmedClients: s.confirmedClients.map((client) => client.phone === next.phone ? {
          ...client, advanceReceived: next.amountPaid, remainingAmount: next.remainingAmount,
          paymentStatus: next.status,
        } : client),
      };
    }, initial ? "Payment updated" : "Payment added");
    onClose();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader><DialogTitle>{initial ? "Edit payment" : "Add payment"}</DialogTitle><DialogDescription>Balances and related records update automatically.</DialogDescription></DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Customer name" required><Input value={record.customerName} onChange={(e) => patch({ customerName: e.target.value })} /></Field>
          <Field label="Contact number"><Input value={record.phone} onChange={(e) => patch({ phone: e.target.value })} /></Field>
          <Field label="Package" required><Input value={record.packageName} onChange={(e) => patch({ packageName: e.target.value })} /></Field>
          <Field label="Total booking amount" required><Input type="number" min="0" value={record.totalAmount} onChange={(e) => patch({ totalAmount: Number(e.target.value) })} /></Field>
          <Field label="Amount paid"><Input type="number" min="0" value={record.amountPaid} onChange={(e) => patch({ amountPaid: Number(e.target.value) })} /></Field>
          <Field label="Payment date"><Input type="date" value={record.paymentDate} onChange={(e) => patch({ paymentDate: e.target.value })} /></Field>
          <Field label="Payment method"><Select value={record.method} onValueChange={(method) => patch({ method })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{["Bank transfer","UPI","Cash","Card","Cheque"].map((method) => <SelectItem key={method} value={method}>{method}</SelectItem>)}</SelectContent></Select></Field>
          <Field label="Reference ID"><Input value={record.reference} onChange={(e) => patch({ reference: e.target.value })} /></Field>
          <Field label="Notes" className="sm:col-span-2"><Textarea value={record.notes} onChange={(e) => patch({ notes: e.target.value })} /></Field>
        </div>
        {error ? <p role="alert" className="text-sm font-medium text-destructive">{error}</p> : null}
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={save}>{initial ? "Save payment" : "Add payment"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ConfirmedClientsPage() {
  const db = useDb();
  const clients = db.confirmedClients ?? [];
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<ConfirmedClient | "new" | null>(null);
  const [deleting, setDeleting] = useState<ConfirmedClient | null>(null);
  const filtered = clients.filter((c) => `${c.fullName} ${c.packageName} ${c.destination}`.toLowerCase().includes(query.toLowerCase()));
  const [selected, setSelected] = useState(clients[0]?.id);
  const client = clients.find((c) => c.id === selected);
  return (
    <div>
      <PageHeader title="Confirmed Clients" description="Central record for confirmed tours, travellers, payments and documents.">
        <Button onClick={() => setEditing("new")}><Plus className="size-4" />Add confirmed client</Button>
      </PageHeader>
      <SearchInput value={query} onChange={setQuery} placeholder="Search confirmed clients" />
      <div className="mt-4 grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <Table><TableHeader><TableRow><TableHead>Customer</TableHead><TableHead>Tour</TableHead><TableHead>Travel dates</TableHead><TableHead>Remaining</TableHead><TableHead>Actions</TableHead></TableRow></TableHeader><TableBody>{filtered.map((c) => <TableRow key={c.id} className={selected === c.id ? "bg-accent/50" : "cursor-pointer"} onClick={() => setSelected(c.id)}><TableCell className="font-medium">{c.fullName}<p className="text-xs text-muted-foreground">{c.phone}</p></TableCell><TableCell>{c.packageName}<p className="text-xs text-muted-foreground">{c.destination}</p></TableCell><TableCell>{c.startDate} – {c.endDate}</TableCell><TableCell>{formatINR(c.remainingAmount)}</TableCell><TableCell><div className="flex gap-1"><Button variant="ghost" size="sm" onClick={(e) => { e.stopPropagation(); setEditing(c); }}>Edit</Button><Button variant="ghost" size="sm" className="text-destructive" onClick={(e) => { e.stopPropagation(); setDeleting(c); }}>Delete</Button></div></TableCell></TableRow>)}</TableBody></Table>
        </div>
        {client ? <Panel title={client.fullName} description={`${client.packageName} · ${client.destination}`}>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm"><dt className="text-muted-foreground">Travel dates</dt><dd>{client.startDate} – {client.endDate}</dd><dt className="text-muted-foreground">Travellers</dt><dd>{client.travellers}</dd><dt className="text-muted-foreground">Hotel</dt><dd>{client.hotel}</dd><dt className="text-muted-foreground">Departure</dt><dd>{client.departureCity}</dd><dt className="text-muted-foreground">Payment</dt><dd><StatusBadge tone={client.paymentStatus === "Paid" ? "success" : "warning"}>{client.paymentStatus}</StatusBadge></dd><dt className="text-muted-foreground">Remaining</dt><dd>{formatINR(client.remainingAmount)}</dd></dl>
          <div className="mt-5 flex gap-2"><Button variant="outline" onClick={() => window.print()}><Printer className="size-4" />Print details</Button><Button onClick={() => toast.success("Tour details ready", { description: "The printable confirmation document can be downloaded from the print dialog." })}><Download className="size-4" />Download</Button></div>
        </Panel> : null}
      </div>
      {editing ? <ConfirmedClientEditor initial={editing === "new" ? null : editing} packages={db.packages} onClose={() => setEditing(null)} /> : null}
      <ConfirmDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)} title={`Delete ${deleting?.fullName ?? "confirmed client"}?`} description="This removes the confirmed-tour record. Sales and payment records remain unchanged." confirmLabel="Delete client" onConfirm={() => {
        if (!deleting) return;
        saveDb((s) => ({ ...s, confirmedClients: s.confirmedClients.filter((c) => c.id !== deleting.id) }), "Confirmed client deleted");
        setDeleting(null);
      }} />
    </div>
  );
}

function ConfirmedClientEditor({ initial, packages, onClose }: { initial: ConfirmedClient | null; packages: TravelPackage[]; onClose: () => void }) {
  const [record, setRecord] = useState<ConfirmedClient>(initial ?? {
    id: "", fullName: "", phone: "", email: "", address: "", travellers: 1, emergencyContact: "",
    packageName: "", destination: "", departureCity: "", startDate: "", endDate: "", days: 1, nights: 0,
    hotel: "", transport: "", pickup: "", inclusions: "", exclusions: "", specialInstructions: "",
    notes: "", totalAmount: 0, advanceReceived: 0, remainingAmount: 0,
    paymentStatus: "Pending", documents: [],
  });
  const [error, setError] = useState("");
  const patch = (value: Partial<ConfirmedClient>) => setRecord((current) => {
    const next = { ...current, ...value };
    next.remainingAmount = Math.max(0, Number(next.totalAmount) - Number(next.advanceReceived));
    next.paymentStatus = next.remainingAmount === 0 ? "Paid" : next.advanceReceived > 0 ? "Partially Paid" : "Pending";
    return next;
  });
  const save = () => {
    if (!record.fullName.trim() || !record.phone.trim() || !record.packageName.trim() || !record.startDate || !record.endDate) {
      setError("Name, phone, package, and travel dates are required.");
      return;
    }
    const next = { ...record, id: record.id || uid("client"), remainingAmount: Math.max(0, record.totalAmount - record.advanceReceived) };
    saveDb((s) => ({ ...s, confirmedClients: initial ? s.confirmedClients.map((c) => c.id === next.id ? next : c) : [...s.confirmedClients, next] }), initial ? "Confirmed client updated" : "Confirmed client added");
    onClose();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader><DialogTitle>{initial ? "Edit confirmed client" : "Add confirmed client"}</DialogTitle><DialogDescription>Customer, tour, and payment details.</DialogDescription></DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Full name" required><Input value={record.fullName} onChange={(e) => patch({ fullName: e.target.value })} /></Field>
          <Field label="Mobile number" required><Input value={record.phone} onChange={(e) => patch({ phone: e.target.value })} /></Field>
          <Field label="Email"><Input type="email" value={record.email} onChange={(e) => patch({ email: e.target.value })} /></Field>
          <Field label="Package" required><Select value={record.packageName} onValueChange={(packageName) => patch({ packageName })}><SelectTrigger><SelectValue placeholder="Select package" /></SelectTrigger><SelectContent>{packages.map((p) => <SelectItem key={p.id} value={p.title}>{p.title}</SelectItem>)}</SelectContent></Select></Field>
          <Field label="Destination"><Input value={record.destination} onChange={(e) => patch({ destination: e.target.value })} /></Field>
          <Field label="Departure city"><Input value={record.departureCity} onChange={(e) => patch({ departureCity: e.target.value })} /></Field>
          <Field label="Start date" required><Input type="date" value={record.startDate} onChange={(e) => patch({ startDate: e.target.value })} /></Field>
          <Field label="End date" required><Input type="date" value={record.endDate} onChange={(e) => patch({ endDate: e.target.value })} /></Field>
          <Field label="Travellers"><Input type="number" min="1" value={record.travellers} onChange={(e) => patch({ travellers: Number(e.target.value) })} /></Field>
          <Field label="Days"><Input type="number" min="1" value={record.days} onChange={(e) => patch({ days: Number(e.target.value) })} /></Field>
          <Field label="Nights"><Input type="number" min="0" value={record.nights} onChange={(e) => patch({ nights: Number(e.target.value) })} /></Field>
          <Field label="Hotel"><Input value={record.hotel} onChange={(e) => patch({ hotel: e.target.value })} /></Field>
          <Field label="Transport"><Input value={record.transport} onChange={(e) => patch({ transport: e.target.value })} /></Field>
          <Field label="Pickup"><Input value={record.pickup} onChange={(e) => patch({ pickup: e.target.value })} /></Field>
          <Field label="Total tour amount"><Input type="number" min="0" value={record.totalAmount} onChange={(e) => patch({ totalAmount: Number(e.target.value) })} /></Field>
          <Field label="Advance received"><Input type="number" min="0" value={record.advanceReceived} onChange={(e) => patch({ advanceReceived: Number(e.target.value) })} /></Field>
          <Field label="Address" className="lg:col-span-3"><Input value={record.address} onChange={(e) => patch({ address: e.target.value })} /></Field>
          <Field label="Inclusions" className="lg:col-span-1"><Textarea value={record.inclusions} onChange={(e) => patch({ inclusions: e.target.value })} /></Field>
          <Field label="Exclusions" className="lg:col-span-1"><Textarea value={record.exclusions} onChange={(e) => patch({ exclusions: e.target.value })} /></Field>
          <Field label="Special instructions" className="lg:col-span-1"><Textarea value={record.specialInstructions} onChange={(e) => patch({ specialInstructions: e.target.value })} /></Field>
        </div>
        {error ? <p role="alert" className="text-sm font-medium text-destructive">{error}</p> : null}
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={save}>{initial ? "Save client" : "Add client"}</Button></DialogFooter>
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
      <PageHeader title="Website Visitors & Users" description="Demo analytics only. Public-site tracking is not connected." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {[
          ["Total visitors", "1,188"], ["Unique visitors", "864"], ["Page views", "2,035"], ["Logged-in users", "48"], ["New / returning", "68% / 32%"],
        ].map(([label, value]) => <Panel key={label}><p className="text-xs text-muted-foreground">{label}</p><p className="mt-2 text-2xl font-semibold">{value}</p></Panel>)}
      </div>
      <div className="mt-5"><Panel title="Daily activity" description="Demonstration data — awaiting website analytics API"><div className="h-72"><ResponsiveContainer width="100%" height="100%"><LineChart data={chart}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="day" /><YAxis /><ChartTooltip /><Line type="monotone" dataKey="visitors" stroke="#f97316" strokeWidth={3} /><Line type="monotone" dataKey="pageViews" stroke="#64748b" strokeWidth={2} /></LineChart></ResponsiveContainer></div></Panel></div>
      <div className="mt-5"><SearchInput value={query} onChange={setQuery} placeholder="Search logged-in users" /></div>
      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Panel title="Logged-in users" description="Registered visitor activity">
          <Table><TableHeader><TableRow><TableHead>User</TableHead><TableHead>Status</TableHead></TableRow></TableHeader><TableBody>{users.map((u) => <TableRow key={u.email}><TableCell className="font-medium">{u.name}<p className="text-xs text-muted-foreground">{u.email}</p></TableCell><TableCell><StatusBadge tone="success">{u.status}</StatusBadge></TableCell></TableRow>)}</TableBody></Table>
        </Panel>
        <Panel title="Popular destinations & packages" description="Sample data from CRM records">
          <ul className="space-y-3">{db.packages.slice(0, 5).map((p) => <li key={p.id} className="flex items-center justify-between text-sm"><span>{p.title}</span><span className="font-semibold tabular-nums">{p.popularity} views</span></li>)}</ul>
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
      const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
      return d.toISOString().slice(0, 10) === yesterday.toISOString().slice(0, 10);
    }
    if (range === "This Month") return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
    if (range === "Last Month") {
      const last = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      return d.getFullYear() === last.getFullYear() && d.getMonth() === last.getMonth();
    }
    if (range === "This Year") return d.getFullYear() === now.getFullYear();
    if (range === "This Week") {
      const start = new Date(now); start.setDate(now.getDate() - now.getDay());
      const end = new Date(start); end.setDate(start.getDate() + 7);
      return d >= start && d < end;
    }
    if (range === "Custom" && (customStart || customEnd)) {
      return (!customStart || d >= new Date(`${customStart}T00:00:00`)) && (!customEnd || d <= new Date(`${customEnd}T23:59:59`));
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
    return [...buckets.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => ({ name: key, ...value }));
  }, [sales, payments]);
  const exportCsv = () => {
    const rows = [
      ["Metric","Value"],
      ["Total sales", String(sales.reduce((n, s) => n + s.saleAmount, 0))],
      ["Payments received", String(payments.reduce((n, p) => n + p.amountPaid, 0))],
      ["Confirmed clients", String(db.confirmedClients.length)],
      ["New enquiries", String(enquiries.filter((e) => e.status === "New").length)],
    ];
    const blob = new Blob([rows.map((row) => row.map((cell) => `"${cell.replaceAll('"','""')}"`).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = `dream-planet-report-${range.toLowerCase().replaceAll(" ", "-")}.csv`; anchor.click();
    URL.revokeObjectURL(url);
    toast.success("CSV exported", { description: "The selected report range was included." });
  };
  return (
    <div>
      <PageHeader title="Reports" description="Generate business reports for a selected date range.">
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => window.print()}><Printer className="size-4" />Print</Button>
          <Button variant="outline" onClick={exportCsv}><Download className="size-4" />Export CSV</Button>
        </div>
      </PageHeader>
      <div className="mb-5 flex flex-wrap gap-2">{["Today","Yesterday","This Week","This Month","Last Month","This Year","Custom"].map((r) => <Button key={r} variant={range === r ? "default" : "outline"} size="sm" onClick={() => setRange(r)}>{r}</Button>)}</div>
      {range === "Custom" ? <div className="mb-5 flex flex-wrap gap-2"><Field label="Start date"><Input type="date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} /></Field><Field label="End date"><Input type="date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} /></Field></div> : null}
      <p className="mb-3 text-xs text-muted-foreground">Selected range: {range} · demonstration reporting data</p>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Total sales", formatINR(sales.reduce((n,s) => n + s.saleAmount, 0))],
          ["Payments received", formatINR(payments.reduce((n,p) => n + p.amountPaid, 0))],
          ["Confirmed clients", String((db.confirmedClients ?? []).length)],
          ["New enquiries", String(enquiries.filter((e) => e.status === "New").length)],
        ].map(([label, value]) => <Panel key={label}><p className="text-xs text-muted-foreground">{label}</p><p className="mt-2 text-2xl font-semibold">{value}</p></Panel>)}
      </div>
      <div className="mt-5"><Panel title="Sales and collection trend" description={`Updated for ${range}`}><div className="h-72"><ResponsiveContainer width="100%" height="100%"><BarChart data={chart}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" /><YAxis /><ChartTooltip /><Bar dataKey="sales" fill="#1e293b" radius={[4,4,0,0]} /><Bar dataKey="received" fill="#f97316" radius={[4,4,0,0]} /></BarChart></ResponsiveContainer></div></Panel></div>
    </div>
  );
}

export function SimpleModulePage({ title, description, items, icon }: { title: string; description: string; items: string[]; icon: "file" | "chart" }) {
  return (
    <div>
      <PageHeader title={title} description={description} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((item) => <Panel key={item}>{icon === "file" ? <FileText className="size-5 text-primary" /> : <BarChart3 className="size-5 text-primary" />}<p className="mt-3 font-semibold">{item}</p><p className="mt-1 text-xs text-muted-foreground">Manage this section from the CRM.</p></Panel>)}
      </div>
    </div>
  );
}

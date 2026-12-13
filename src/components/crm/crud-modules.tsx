import { useMemo, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { ConfirmDialog, Field, PageHeader, SearchInput, StatusBadge, publishTone } from "./ui";
import { nowIso, uid } from "@/lib/crm/format";
import { createSeed } from "@/lib/crm/seed";
import { saveDb, useDb } from "@/lib/crm/store";
import type { Enquiry, EnquiryStatus, Review, TravelPackage } from "@/lib/crm/types";

export function PackagesManager() {
  const db = useDb();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [editing, setEditing] = useState<TravelPackage | "new" | null>(null);
  const [deleting, setDeleting] = useState<TravelPackage | null>(null);
  const filtered = db.packages.filter((p) =>
    `${p.title} ${p.category}`.toLowerCase().includes(query.toLowerCase()) &&
    (status === "all" || p.status === status),
  );
  return (
    <div>
      <PageHeader title="Packages" description="Manage tour packages and their website relationship data.">
        <Button onClick={() => setEditing("new")}><Plus className="size-4" />Add package</Button>
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput value={query} onChange={setQuery} placeholder="Search packages" />
        <Select value={status} onValueChange={setStatus}><SelectTrigger aria-label="Package status" className="w-44"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem><SelectItem value="published">Published</SelectItem><SelectItem value="draft">Draft</SelectItem></SelectContent></Select>
      </div>
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <Table><TableHeader><TableRow><TableHead>Package</TableHead><TableHead>Destination</TableHead><TableHead>Duration</TableHead><TableHead>Status</TableHead><TableHead>Actions</TableHead></TableRow></TableHeader><TableBody>{filtered.map((p) => {
          const destination = db.destinations.find((d) => d.id === p.destinationId);
          return <TableRow key={p.id}><TableCell className="font-semibold">{p.title}<p className="text-xs text-muted-foreground">{p.category}</p></TableCell><TableCell>{destination?.name ?? "—"}</TableCell><TableCell>{p.days}D / {p.nights}N</TableCell><TableCell><StatusBadge tone={publishTone(p.status)}>{p.status}</StatusBadge></TableCell><TableCell><div className="flex gap-1"><Button variant="ghost" size="icon" aria-label={`Edit ${p.title}`} onClick={() => setEditing(p)}><Pencil className="size-4" /></Button><Button variant="ghost" size="icon" aria-label={`Delete ${p.title}`} onClick={() => setDeleting(p)}><Trash2 className="size-4 text-destructive" /></Button></div></TableCell></TableRow>;
        })}</TableBody></Table>
      </div>
      {editing ? <PackageEditor initial={editing === "new" ? null : editing} onClose={() => setEditing(null)} /> : null}
      <ConfirmDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)} title={`Delete ${deleting?.title ?? "package"}?`} description="Delete only this package. Linked enquiries and sales records will keep their existing package name." confirmLabel="Delete package" onConfirm={() => {
        if (!deleting) return;
        saveDb((s) => ({ ...s, packages: s.packages.filter((p) => p.id !== deleting.id) }), "Package deleted");
        setDeleting(null);
      }} />
    </div>
  );
}

function PackageEditor({ initial, onClose }: { initial: TravelPackage | null; onClose: () => void }) {
  const db = useDb();
  const [record, setRecord] = useState<TravelPackage>(initial ?? {
    id: "", slug: "", title: "", destinationId: db.destinations[0]?.id ?? "", category: "Family",
    summary: "", image: "", gallery: [], price: 0, priceNote: "", days: 1, nights: 0,
    popularity: 0, signature: false, highlights: [], itinerary: [], inclusions: [],
    exclusions: [], info: [], departureCityIds: [], status: "draft", visible: true, updatedAt: "",
  });
  const [error, setError] = useState("");
  const patch = (value: Partial<TravelPackage>) => setRecord((current) => ({ ...current, ...value }));
  const save = () => {
    if (!record.title.trim() || !record.destinationId || record.price < 0 || record.days < 1) {
      setError("Title, destination, valid price, and duration are required.");
      return;
    }
    const next = { ...record, id: record.id || uid("package"), slug: record.slug || record.title.toLowerCase().replace(/[^a-z0-9]+/g, "-"), updatedAt: nowIso() };
    saveDb((s) => ({ ...s, packages: initial ? s.packages.map((p) => p.id === next.id ? next : p) : [...s.packages, next] }), initial ? "Package updated" : "Package added");
    onClose();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>{initial ? "Edit package" : "Add package"}</DialogTitle><DialogDescription>Packages use existing destinations and departure cities.</DialogDescription></DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Package title" required><Input value={record.title} onChange={(e) => patch({ title: e.target.value })} /></Field>
          <Field label="Destination" required><Select value={record.destinationId} onValueChange={(destinationId) => patch({ destinationId })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{db.destinations.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent></Select></Field>
          <Field label="Category"><Select value={record.category} onValueChange={(category) => patch({ category })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{["Corporate","Honeymoon","Family","Adventure","Group","Luxury","Spiritual"].map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select></Field>
          <Field label="Price"><Input type="number" min="0" value={record.price} onChange={(e) => patch({ price: Number(e.target.value) })} /></Field>
          <Field label="Days"><Input type="number" min="1" value={record.days} onChange={(e) => patch({ days: Number(e.target.value) })} /></Field>
          <Field label="Nights"><Input type="number" min="0" value={record.nights} onChange={(e) => patch({ nights: Number(e.target.value) })} /></Field>
          <Field label="Price note" className="sm:col-span-2"><Input value={record.priceNote} onChange={(e) => patch({ priceNote: e.target.value })} /></Field>
          <Field label="Summary" className="sm:col-span-2"><Textarea value={record.summary} onChange={(e) => patch({ summary: e.target.value })} /></Field>
          <Field label="Highlights (one per line)" className="sm:col-span-2"><Textarea value={record.highlights.join("\n")} onChange={(e) => patch({ highlights: e.target.value.split("\n").filter(Boolean) })} /></Field>
          <Field label="Inclusions (one per line)" className="sm:col-span-2"><Textarea value={record.inclusions.join("\n")} onChange={(e) => patch({ inclusions: e.target.value.split("\n").filter(Boolean) })} /></Field>
          <Field label="Exclusions (one per line)" className="sm:col-span-2"><Textarea value={record.exclusions.join("\n")} onChange={(e) => patch({ exclusions: e.target.value.split("\n").filter(Boolean) })} /></Field>
          <Field label="Departure cities" className="sm:col-span-2">
            <div className="grid gap-2 sm:grid-cols-3">{db.cities.map((city) => <label key={city.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={record.departureCityIds.includes(city.id)} onChange={(e) => patch({ departureCityIds: e.target.checked ? [...record.departureCityIds, city.id] : record.departureCityIds.filter((id) => id !== city.id) })} />{city.name}</label>)}</div>
          </Field>
          <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2 sm:col-span-2"><span className="text-sm font-medium">Published</span><Switch checked={record.status === "published"} onCheckedChange={(checked) => patch({ status: checked ? "published" : "draft" })} /></div>
        </div>
        {error ? <p role="alert" className="text-sm font-medium text-destructive">{error}</p> : null}
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={save}>{initial ? "Save package" : "Add package"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function EnquiriesManager() {
  const db = useDb();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [editing, setEditing] = useState<Enquiry | "new" | null>(null);
  const [deleting, setDeleting] = useState<Enquiry | null>(null);
  const filtered = db.enquiries.filter((e) =>
    `${e.name} ${e.phone} ${e.email}`.toLowerCase().includes(query.toLowerCase()) &&
    (status === "all" || e.status === status),
  );
  const convert = (e: Enquiry) => {
    const duplicate = db.confirmedClients.find((c) => c.phone === e.phone);
    if (duplicate) {
      toast.info("Already confirmed", { description: `${duplicate.fullName} is already a confirmed client.` });
      return;
    }
    const destination = db.destinations.find((d) => d.id === e.destinationId);
    const pkg = db.packages.find((p) => p.id === e.packageId);
    saveDb((s) => ({
      ...s,
      enquiries: s.enquiries.map((x) => x.id === e.id ? { ...x, status: "Converted" as EnquiryStatus } : x),
      confirmedClients: [...s.confirmedClients, {
        id: uid("client"), fullName: e.name, phone: e.phone, email: e.email, address: "",
        travellers: 1, emergencyContact: "", packageName: pkg?.title ?? "", destination: destination?.name ?? "",
        departureCity: "", startDate: "", endDate: "", days: pkg?.days ?? 1, nights: pkg?.nights ?? 0,
        hotel: "", transport: "", pickup: "", inclusions: pkg?.inclusions.join(", ") ?? "",
        exclusions: pkg?.exclusions.join(", ") ?? "", specialInstructions: "", notes: e.message,
        totalAmount: pkg?.price ?? 0, advanceReceived: 0, remainingAmount: pkg?.price ?? 0,
        paymentStatus: "Pending" as const, documents: [],
      }],
    }), "Enquiry converted to confirmed client");
  };
  return (
    <div>
      <PageHeader title="Enquiries" description="Manage website and manual enquiry records."><Button onClick={() => setEditing("new")}><Plus className="size-4" />Add enquiry</Button></PageHeader>
      <div className="mb-4 flex flex-wrap gap-2"><SearchInput value={query} onChange={setQuery} placeholder="Search enquiries" /><Select value={status} onValueChange={setStatus}><SelectTrigger aria-label="Enquiry status" className="w-44"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem>{["New","Contacted","Follow-up","Converted","Closed"].map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent></Select></div>
      <div className="overflow-hidden rounded-xl border border-border bg-card"><Table><TableHeader><TableRow><TableHead>Customer</TableHead><TableHead>Type</TableHead><TableHead>Status</TableHead><TableHead>Submitted</TableHead><TableHead>Actions</TableHead></TableRow></TableHeader><TableBody>{filtered.map((e) => <TableRow key={e.id}><TableCell className="font-semibold">{e.name}<p className="text-xs text-muted-foreground">{e.phone}</p></TableCell><TableCell>{e.type}</TableCell><TableCell><Select value={e.status} onValueChange={(value) => saveDb((s) => ({ ...s, enquiries: s.enquiries.map((x) => x.id === e.id ? { ...x, status: value as EnquiryStatus } : x) }), "Enquiry status updated")}><SelectTrigger className="w-36"><SelectValue /></SelectTrigger><SelectContent>{["New","Contacted","Follow-up","Converted","Closed"].map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent></Select></TableCell><TableCell>{e.submittedAt.slice(0, 10)}</TableCell><TableCell><div className="flex gap-1"><Button variant="ghost" size="sm" onClick={() => setEditing(e)}>Edit</Button>{e.status !== "Converted" ? <Button variant="ghost" size="sm" onClick={() => convert(e)}>Convert</Button> : null}<Button variant="ghost" size="sm" className="text-destructive" onClick={() => setDeleting(e)}>Delete</Button></div></TableCell></TableRow>)}</TableBody></Table></div>
      {editing ? <EnquiryEditor initial={editing === "new" ? null : editing} onClose={() => setEditing(null)} /> : null}
      <ConfirmDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)} title={`Delete ${deleting?.name ?? "enquiry"}?`} description="This removes the enquiry record. Confirmed client records remain unchanged." confirmLabel="Delete enquiry" onConfirm={() => { if (!deleting) return; saveDb((s) => ({ ...s, enquiries: s.enquiries.filter((e) => e.id !== deleting.id) }), "Enquiry deleted"); setDeleting(null); }} />
    </div>
  );
}

function EnquiryEditor({ initial, onClose }: { initial: Enquiry | null; onClose: () => void }) {
  const db = useDb();
  const [record, setRecord] = useState<Enquiry>(initial ?? {
    id: "", sample: false, type: "Custom trip", name: "", phone: "", email: "",
    destinationId: "", packageId: "", submittedAt: new Date().toISOString(), status: "New",
    fields: [], message: "", notes: [], followUpDate: "",
  });
  const [error, setError] = useState("");
  const save = () => {
    if (!record.name.trim() || !record.phone.trim()) {
      setError("Customer name and phone number are required.");
      return;
    }
    const next = { ...record, id: record.id || uid("enq"), submittedAt: record.submittedAt || new Date().toISOString() };
    saveDb((s) => ({ ...s, enquiries: initial ? s.enquiries.map((e) => e.id === next.id ? next : e) : [...s.enquiries, next] }), initial ? "Enquiry updated" : "Enquiry added");
    onClose();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader><DialogTitle>{initial ? "Edit enquiry" : "Add enquiry"}</DialogTitle><DialogDescription>Customer and follow-up details.</DialogDescription></DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" required><Input value={record.name} onChange={(e) => setRecord({ ...record, name: e.target.value })} /></Field>
          <Field label="Phone" required><Input value={record.phone} onChange={(e) => setRecord({ ...record, phone: e.target.value })} /></Field>
          <Field label="Email"><Input type="email" value={record.email} onChange={(e) => setRecord({ ...record, email: e.target.value })} /></Field>
          <Field label="Enquiry type"><Select value={record.type} onValueChange={(type) => setRecord({ ...record, type: type as Enquiry["type"] })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{["Custom trip","Package enquiry","Contact","Callback","Corporate","Honeymoon","Family","Adventure","Group","Luxury"].map((type) => <SelectItem key={type} value={type}>{type}</SelectItem>)}</SelectContent></Select></Field>
          <Field label="Destination"><Select value={record.destinationId || "__none"} onValueChange={(destinationId) => setRecord({ ...record, destinationId: destinationId === "__none" ? "" : destinationId })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="__none">No destination</SelectItem>{db.destinations.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent></Select></Field>
          <Field label="Status"><Select value={record.status} onValueChange={(status) => setRecord({ ...record, status: status as EnquiryStatus })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{["New","Contacted","Follow-up","Converted","Closed"].map((status) => <SelectItem key={status} value={status}>{status}</SelectItem>)}</SelectContent></Select></Field>
          <Field label="Follow-up date"><Input type="date" value={record.followUpDate} onChange={(e) => setRecord({ ...record, followUpDate: e.target.value })} /></Field>
          <Field label="Package"><Select value={record.packageId || "__none"} onValueChange={(packageId) => setRecord({ ...record, packageId: packageId === "__none" ? "" : packageId })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="__none">No package</SelectItem>{db.packages.map((p) => <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>)}</SelectContent></Select></Field>
          <Field label="Message" className="sm:col-span-2"><Textarea value={record.message} onChange={(e) => setRecord({ ...record, message: e.target.value })} /></Field>
        </div>
        {error ? <p role="alert" className="text-sm font-medium text-destructive">{error}</p> : null}
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={save}>{initial ? "Save enquiry" : "Add enquiry"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ReviewsManager() {
  const db = useDb();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [editing, setEditing] = useState<Review | "new" | null>(null);
  const [deleting, setDeleting] = useState<Review | null>(null);
  const filtered = db.reviews.filter((r) =>
    `${r.name} ${r.title} ${r.text}`.toLowerCase().includes(query.toLowerCase()) &&
    (status === "all" || r.status === status),
  );
  return (
    <div>
      <PageHeader title="Reviews" description="Moderate and feature traveller reviews."><Button onClick={() => setEditing("new")}><Plus className="size-4" />Add review</Button></PageHeader>
      <div className="mb-4 flex gap-2"><SearchInput value={query} onChange={setQuery} placeholder="Search reviews" /><Select value={status} onValueChange={setStatus}><SelectTrigger aria-label="Review status" className="w-44"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem><SelectItem value="pending">Pending</SelectItem><SelectItem value="published">Published</SelectItem><SelectItem value="rejected">Rejected</SelectItem></SelectContent></Select></div>
      <div className="overflow-hidden rounded-xl border border-border bg-card"><Table><TableHeader><TableRow><TableHead>Reviewer</TableHead><TableHead>Review</TableHead><TableHead>Status</TableHead><TableHead>Actions</TableHead></TableRow></TableHeader><TableBody>{filtered.map((r) => <TableRow key={r.id}><TableCell className="font-semibold">{r.name}<p className="text-xs text-muted-foreground">{r.rating}/5</p></TableCell><TableCell><p className="max-w-md truncate">{r.title}</p></TableCell><TableCell><StatusBadge tone={r.status === "published" ? "success" : r.status === "pending" ? "warning" : "danger"}>{r.status}</StatusBadge></TableCell><TableCell><div className="flex gap-1"><Button variant="ghost" size="sm" onClick={() => setEditing(r)}>Edit</Button><Button variant="ghost" size="sm" onClick={() => saveDb((s) => ({ ...s, reviews: s.reviews.map((x) => x.id === r.id ? { ...x, status: "published" as const } : x) }), "Review published")}>Approve</Button><Button variant="ghost" size="sm" onClick={() => saveDb((s) => ({ ...s, reviews: s.reviews.map((x) => x.id === r.id ? { ...x, status: "rejected" as const } : x) }), "Review rejected")}>Reject</Button><Button variant="ghost" size="sm" className="text-destructive" onClick={() => setDeleting(r)}>Delete</Button></div></TableCell></TableRow>)}</TableBody></Table></div>
      {editing ? <ReviewEditor initial={editing === "new" ? null : editing} onClose={() => setEditing(null)} /> : null}
      <ConfirmDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)} title={`Delete review from ${deleting?.name ?? "customer"}?`} description="This removes the demo review." confirmLabel="Delete review" onConfirm={() => { if (!deleting) return; saveDb((s) => ({ ...s, reviews: s.reviews.filter((r) => r.id !== deleting.id) }), "Review deleted"); setDeleting(null); }} />
    </div>
  );
}

function ReviewEditor({ initial, onClose }: { initial: Review | null; onClose: () => void }) {
  const db = useDb();
  const [record, setRecord] = useState<Review>(initial ?? { id: "", name: "", rating: 5, title: "", text: "", destinationId: db.destinations[0]?.id ?? "", images: [], createdAt: new Date().toISOString(), status: "pending", featured: false });
  const [error, setError] = useState("");
  const save = () => {
    if (!record.name.trim() || !record.title.trim() || !record.text.trim()) {
      setError("Name, title, and review text are required.");
      return;
    }
    const next = { ...record, id: record.id || uid("review") };
    saveDb((s) => ({ ...s, reviews: initial ? s.reviews.map((r) => r.id === next.id ? next : r) : [next, ...s.reviews] }), initial ? "Review updated" : "Review added");
    onClose();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader><DialogTitle>{initial ? "Edit review" : "Add review"}</DialogTitle></DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Reviewer name" required><Input value={record.name} onChange={(e) => setRecord({ ...record, name: e.target.value })} /></Field>
          <Field label="Rating"><Select value={String(record.rating)} onValueChange={(rating) => setRecord({ ...record, rating: Number(rating) })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{[1,2,3,4,5].map((r) => <SelectItem key={r} value={String(r)}>{r} star</SelectItem>)}</SelectContent></Select></Field>
          <Field label="Destination"><Select value={record.destinationId} onValueChange={(destinationId) => setRecord({ ...record, destinationId })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{db.destinations.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent></Select></Field>
          <Field label="Status"><Select value={record.status} onValueChange={(status) => setRecord({ ...record, status: status as Review["status"] })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="pending">Pending</SelectItem><SelectItem value="published">Published</SelectItem><SelectItem value="rejected">Rejected</SelectItem></SelectContent></Select></Field>
          <Field label="Title" className="sm:col-span-2"><Input value={record.title} onChange={(e) => setRecord({ ...record, title: e.target.value })} /></Field>
          <Field label="Review text" className="sm:col-span-2"><Textarea value={record.text} onChange={(e) => setRecord({ ...record, text: e.target.value })} /></Field>
          <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2 sm:col-span-2"><span className="text-sm font-medium">Featured</span><Switch checked={record.featured} onCheckedChange={(featured) => setRecord({ ...record, featured })} /></div>
        </div>
        {error ? <p role="alert" className="text-sm font-medium text-destructive">{error}</p> : null}
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={save}>{initial ? "Save review" : "Add review"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function GeneralSettingsManager() {
  const db = useDb();
  const [settings, setSettings] = useState(structuredClone(db.settings));
  const [resetOpen, setResetOpen] = useState(false);
  const save = () => saveDb((s) => ({ ...s, settings }), "General settings saved");
  const restore = () => {
    const original = createSeed().settings;
    setSettings(original);
    saveDb((s) => ({ ...s, settings: original }), "Default settings restored");
  };
  return (
    <div>
      <PageHeader title="General Settings" description="Manage business, website, social, popup, and SEO settings.">
        <Button variant="outline" onClick={restore}>Restore defaults</Button>
        <Button onClick={save}>Save settings</Button>
      </PageHeader>
      <div className="grid gap-5 xl:grid-cols-2">
        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="font-semibold">Business information</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Field label="Business name"><Input value={settings.business.name} onChange={(e) => setSettings({ ...settings, business: { ...settings.business, name: e.target.value } })} /></Field>
            <Field label="Tagline"><Input value={settings.business.tagline} onChange={(e) => setSettings({ ...settings, business: { ...settings.business, tagline: e.target.value } })} /></Field>
            <Field label="Phone"><Input value={settings.business.phone} onChange={(e) => setSettings({ ...settings, business: { ...settings.business, phone: e.target.value } })} /></Field>
            <Field label="Email"><Input value={settings.business.email} onChange={(e) => setSettings({ ...settings, business: { ...settings.business, email: e.target.value } })} /></Field>
            <Field label="Address" className="sm:col-span-2"><Textarea value={settings.business.address} onChange={(e) => setSettings({ ...settings, business: { ...settings.business, address: e.target.value } })} /></Field>
          </div>
        </section>
        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="font-semibold">Social and SEO</h2>
          <div className="mt-4 grid gap-3">
            <Field label="Instagram"><Input value={settings.social.instagram} onChange={(e) => setSettings({ ...settings, social: { ...settings.social, instagram: e.target.value } })} /></Field>
            <Field label="Facebook"><Input value={settings.social.facebook} onChange={(e) => setSettings({ ...settings, social: { ...settings.social, facebook: e.target.value } })} /></Field>
            <Field label="SEO title"><Input value={settings.seo.title} onChange={(e) => setSettings({ ...settings, seo: { ...settings.seo, title: e.target.value } })} /></Field>
            <Field label="SEO description"><Textarea value={settings.seo.description} onChange={(e) => setSettings({ ...settings, seo: { ...settings.seo, description: e.target.value } })} /></Field>
          </div>
        </section>
      </div>
      <div className="mt-5 rounded-xl border border-destructive/30 bg-card p-5">
        <h2 className="font-semibold text-destructive">Reset demo data</h2>
        <p className="mt-1 text-sm text-muted-foreground">Restores the original sample dataset and removes browser-created demo changes.</p>
        <Button variant="destructive" className="mt-4" onClick={() => setResetOpen(true)}>Reset Demo Data</Button>
      </div>
      <ConfirmDialog open={resetOpen} onOpenChange={setResetOpen} title="Reset all demo data?" description="This replaces every locally edited CRM record with the original demo dataset." confirmLabel="Reset demo data" onConfirm={() => {
        saveDb(() => createSeed(), "Demo data reset");
        setResetOpen(false);
      }} />
    </div>
  );
}

export function ExperiencesManager() {
  const db = useDb();
  const [active, setActive] = useState(db.pages.find((p) => p.kind === "experience")?.id ?? "");
  const page = db.pages.find((p) => p.id === active);
  const [draft, setDraft] = useState<any>(null);
  const current = draft?.id === active ? draft : page;
  const save = () => {
    if (!current) return;
    saveDb((s) => ({ ...s, pages: s.pages.map((p) => p.id === current.id ? { ...current, updatedAt: nowIso() } : p) }), "Experience content saved");
    setDraft(null);
  };
  return (
    <div>
      <PageHeader title="Experiences" description="Edit fixed experience category content. Layout and section order remain fixed."><Button onClick={save}>Save experience</Button></PageHeader>
      <div className="grid gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
        <section className="rounded-xl border border-border bg-card p-2">
          {db.pages.filter((p) => p.kind === "experience").map((p) => <button key={p.id} onClick={() => { setActive(p.id); setDraft(null); }} className={`mb-1 w-full rounded-lg px-3 py-2 text-left text-sm ${active === p.id ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>{p.name}</button>)}
        </section>
        {current ? <section className="rounded-xl border border-border bg-card p-5"><div className="space-y-4">{current.sections.map((section: any) => <fieldset key={section.id} className="rounded-lg border border-border p-4"><legend className="px-2 text-sm font-semibold">{section.name}</legend><div className="space-y-3">{section.fields.filter((field: any) => field.type === "text" || field.type === "textarea" || field.type === "link").map((field: any) => <Field key={field.key} label={field.label}>{field.type === "textarea" ? <Textarea value={String(field.value)} onChange={(e) => setDraft({ ...current, sections: current.sections.map((s: any) => s.id === section.id ? { ...s, fields: s.fields.map((f: any) => f.key === field.key ? { ...f, value: e.target.value } : f) } : s) })} /> : <Input value={String(field.value)} onChange={(e) => setDraft({ ...current, sections: current.sections.map((s: any) => s.id === section.id ? { ...s, fields: s.fields.map((f: any) => f.key === field.key ? { ...f, value: e.target.value } : f) } : s) })} />}</Field>)}</div></fieldset>)}</div></section> : null}
      </div>
    </div>
  );
}

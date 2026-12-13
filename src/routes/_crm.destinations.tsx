import { useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Eye, EyeOff, Map, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { ImageField } from "@/components/crm/editors";
import {
  ConfirmDialog,
  EmptyState,
  Field,
  FilterSelect,
  PageHeader,
  Pager,
  SearchInput,
  SortHead,
  StatusBadge,
  Thumb,
  Toolbar,
  publishTone,
} from "@/components/crm/ui";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { formatDate, nowIso, slugify, uid } from "@/lib/crm/format";
import { crmHead, mergeSearch } from "@/lib/crm/head";
import { listSearchSchema, paginate, sortRows, type ListSearch } from "@/lib/crm/list-search";
import { packagesForDestination, slugError } from "@/lib/crm/rules";
import { saveDb, useDb } from "@/lib/crm/store";
import type { Destination } from "@/lib/crm/types";

export const Route = createFileRoute("/_crm/destinations")({
  validateSearch: listSearchSchema,
  head: () => crmHead("Destinations", "Manage the destinations shown on the Dream Planet website."),
  component: DestinationsPage,
});

const blank = (): Destination => ({
  id: "",
  slug: "",
  name: "",
  country: "",
  region: "domestic",
  mood: "",
  description: "",
  bestTime: "",
  image: "",
  status: "draft",
  seoTitle: "",
  seoDescription: "",
  updatedAt: "",
  itinerary: [],
  itineraryPdf: null,
});

function DestinationsPage() {
  const db = useDb();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const set = (patch: ListSearch) =>
    void navigate({ to: ".", search: (prev) => mergeSearch(prev, patch), replace: true });
  const [deleting, setDeleting] = useState<Destination | null>(null);

  const count = (id: string) => packagesForDestination(db.packages, id).length;
  const q = (search.q ?? "").trim().toLowerCase();
  const filtered = db.destinations.filter(
    (d) =>
      (!q || `${d.name} ${d.country} ${d.mood}`.toLowerCase().includes(q)) &&
      (!search.type || d.region === search.type) &&
      (!search.status || d.status === search.status),
  );
  const sorted = sortRows(filtered, search.sort ?? "name", (d, key) =>
    key === "packages" ? count(d.id) : key === "updated" ? d.updatedAt : key === "country" ? d.country : d.name,
  );
  const page = paginate(sorted, search.page);
  const editing =
    search.view === "new" ? blank() : (db.destinations.find((d) => d.id === search.view) ?? null);

  const togglePublish = (d: Destination) =>
    saveDb(
      (s) => ({
        ...s,
        destinations: s.destinations.map((x) =>
          x.id === d.id
            ? { ...x, status: x.status === "published" ? "draft" : "published", updatedAt: nowIso() }
            : x,
        ),
      }),
      d.status === "published" ? `${d.name} unpublished` : `${d.name} published`,
    );

  const askDelete = (d: Destination) => {
    const n = count(d.id);
    if (n > 0) {
      toast.error(`${d.name} can't be deleted yet`, {
        description: `${n} package${n === 1 ? " is" : "s are"} linked to it. Move or delete ${n === 1 ? "it" : "them"} first.`,
      });
      return;
    }
    setDeleting(d);
  };

  return (
    <div>
      <PageHeader
        title="Destinations"
        description="The places Dream Planet travels to. Each destination groups its packages on the website."
      >
        <Button onClick={() => set({ view: "new" })}>
          <Plus className="size-4" />
          Add destination
        </Button>
      </PageHeader>

      <Toolbar>
        <SearchInput value={search.q ?? ""} onChange={(v) => set({ q: v })} placeholder="Search destinations" />
        <FilterSelect
          label="Region"
          value={search.type}
          onChange={(v) => set({ type: v })}
          allLabel="All regions"
          options={[
            { value: "domestic", label: "Domestic" },
            { value: "international", label: "International" },
          ]}
        />
        <FilterSelect
          label="Status"
          value={search.status}
          onChange={(v) => set({ status: v })}
          allLabel="All statuses"
          options={[
            { value: "published", label: "Published" },
            { value: "draft", label: "Draft" },
          ]}
        />
      </Toolbar>

      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
        {page.total === 0 ? (
          <EmptyState
            icon={<Map className="size-5" />}
            title={db.destinations.length === 0 ? "No destinations yet" : "No destinations match"}
            description={
              db.destinations.length === 0
                ? "Add your first destination to start building packages for it."
                : "Try a different search or clear the filters."
            }
            action={
              db.destinations.length === 0 ? (
                <Button onClick={() => set({ view: "new" })}>Add destination</Button>
              ) : (
                <Button variant="outline" asChild>
                  <Link to="/destinations">Clear filters</Link>
                </Button>
              )
            }
          />
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-5">
                    <SortHead label="Destination" sortKey="name" sort={search.sort ?? "name"} onSort={(sort) => set({ sort })} />
                  </TableHead>
                  <TableHead>
                    <SortHead label="Country" sortKey="country" sort={search.sort} onSort={(sort) => set({ sort })} />
                  </TableHead>
                  <TableHead>Region</TableHead>
                  <TableHead>Best time</TableHead>
                  <TableHead>
                    <SortHead label="Packages" sortKey="packages" sort={search.sort} onSort={(sort) => set({ sort })} />
                  </TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>
                    <SortHead label="Updated" sortKey="updated" sort={search.sort} onSort={(sort) => set({ sort })} />
                  </TableHead>
                  <TableHead className="w-12 pr-5" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {page.rows.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell className="pl-5">
                      <button type="button" onClick={() => set({ view: d.id })} className="flex items-center gap-3 text-left">
                        <Thumb src={d.image} alt="" />
                        <span className="min-w-0">
                          <span className="block font-semibold text-foreground">{d.name}</span>
                          <span className="block whitespace-nowrap text-xs text-muted-foreground">{d.mood || "—"}</span>
                        </span>
                      </button>
                    </TableCell>
                    <TableCell>{d.country}</TableCell>
                    <TableCell className="capitalize">{d.region}</TableCell>
                    <TableCell className="whitespace-nowrap">{d.bestTime || "—"}</TableCell>
                    <TableCell className="tabular-nums">{count(d.id)}</TableCell>
                    <TableCell>
                      <StatusBadge tone={publishTone(d.status)}>
                        {d.status === "published" ? "Published" : "Draft"}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(d.updatedAt)}</TableCell>
                    <TableCell className="pr-5">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" aria-label={`Actions for ${d.name}`}>
                            <MoreHorizontal className="size-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => set({ view: d.id })}>
                            <Pencil className="size-4" /> Edit
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => togglePublish(d)}>
                            {d.status === "published" ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                            {d.status === "published" ? "Unpublish" : "Publish"}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => askDelete(d)}>
                            <Trash2 className="size-4" /> Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Pager current={page.current} pages={page.pages} total={page.total} noun="destination" onPage={(p) => set({ page: p })} />
          </>
        )}
      </div>

      {editing ? (
        <DestinationEditor
          key={editing.id || "new"}
          initial={editing}
          others={db.destinations}
          onClose={() => set({ view: undefined })}
        />
      ) : null}

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete ${deleting?.name ?? "destination"}?`}
        description="This removes the destination from the CRM. This can't be undone."
        confirmLabel="Delete destination"
        onConfirm={() => {
          if (!deleting) return;
          saveDb(
            (s) => ({ ...s, destinations: s.destinations.filter((x) => x.id !== deleting.id) }),
            `${deleting.name} deleted`,
          );
          setDeleting(null);
        }}
      />
    </div>
  );
}

function DestinationEditor({
  initial,
  others,
  onClose,
}: {
  initial: Destination;
  others: Destination[];
  onClose: () => void;
}) {
  const isNew = !initial.id;
  const [d, setD] = useState(initial);
  const [slugTouched, setSlugTouched] = useState(!isNew);
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const patch = (p: Partial<Destination>) => setD((prev) => ({ ...prev, ...p }));

  const save = () => {
    const next: Record<string, string | null> = {
      name: d.name.trim() ? null : "Destination name is required.",
      slug: slugError(d.slug, others, isNew ? null : d.id),
      country: d.country.trim() ? null : "Country is required.",
      description: d.description.trim() ? null : "Add a short description.",
    };
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;
    const record: Destination = { ...d, id: isNew ? uid("dest") : d.id, updatedAt: nowIso() };
    const ok = saveDb(
      (s) => ({
        ...s,
        destinations: isNew
          ? [...s.destinations, record]
          : s.destinations.map((x) => (x.id === record.id ? record : x)),
      }),
      isNew ? `${record.name} added` : `${record.name} saved`,
    );
    if (ok) onClose();
  };

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-xl">
        <SheetHeader className="border-b border-border px-6 py-5 text-left">
          <SheetTitle>{isNew ? "Add destination" : `Edit ${initial.name}`}</SheetTitle>
          <SheetDescription>Fields marked * are required.</SheetDescription>
        </SheetHeader>
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Destination name" htmlFor="d-name" required error={errors["name"]}>
              <Input
                id="d-name"
                value={d.name}
                onChange={(e) =>
                  patch(slugTouched ? { name: e.target.value } : { name: e.target.value, slug: slugify(e.target.value) })
                }
              />
            </Field>
            <Field label="Slug" htmlFor="d-slug" required error={errors["slug"]} hint="Used in the website address.">
              <Input
                id="d-slug"
                value={d.slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  patch({ slug: e.target.value });
                }}
              />
            </Field>
            <Field label="Country" htmlFor="d-country" required error={errors["country"]}>
              <Input id="d-country" value={d.country} onChange={(e) => patch({ country: e.target.value })} />
            </Field>
            <Field label="Region">
              <Select value={d.region} onValueChange={(v) => patch({ region: v === "international" ? "international" : "domestic" })}>
                <SelectTrigger aria-label="Region">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="domestic">Domestic</SelectItem>
                  <SelectItem value="international">International</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Mood" htmlFor="d-mood" hint="A short phrase, e.g. “Paradise on earth”.">
              <Input id="d-mood" value={d.mood} onChange={(e) => patch({ mood: e.target.value })} />
            </Field>
            <Field label="Best time to visit" htmlFor="d-best" hint="e.g. Mar – Oct">
              <Input id="d-best" value={d.bestTime} onChange={(e) => patch({ bestTime: e.target.value })} />
            </Field>
          </div>
          <Field label="Description" htmlFor="d-desc" required error={errors["description"]}>
            <Textarea id="d-desc" rows={3} value={d.description} onChange={(e) => patch({ description: e.target.value })} />
          </Field>
          <Field label="Main image">
            <ImageField value={d.image} alt={d.name || "Destination"} onChange={(image) => patch({ image })} />
          </Field>
          <section className="space-y-3 rounded-lg border border-border p-4">
            <div className="flex items-center justify-between">
              <div><p className="text-sm font-semibold">Itinerary</p><p className="text-xs text-muted-foreground">Add manual days or attach a PDF; both can be used together.</p></div>
              <Button type="button" variant="outline" size="sm" onClick={() => patch({ itinerary: [...(d.itinerary ?? []), { day: (d.itinerary?.length ?? 0) + 1, title: "", description: "", activities: "", meals: "", accommodation: "", notes: "" }] })}><Plus className="size-4" />Add day</Button>
            </div>
            {(d.itinerary ?? []).map((day, index) => (
              <div key={index} className="grid gap-2 rounded-md border border-border p-3 sm:grid-cols-2">
                <Field label="Day number"><Input type="number" min="1" value={day.day} onChange={(e) => patch({ itinerary: d.itinerary?.map((x, i) => i === index ? { ...x, day: Number(e.target.value) } : x) })} /></Field>
                <Field label="Day title"><Input value={day.title} onChange={(e) => patch({ itinerary: d.itinerary?.map((x, i) => i === index ? { ...x, title: e.target.value } : x) })} /></Field>
                <Field label="Description" className="sm:col-span-2"><Textarea rows={2} value={day.description} onChange={(e) => patch({ itinerary: d.itinerary?.map((x, i) => i === index ? { ...x, description: e.target.value } : x) })} /></Field>
                <Field label="Activities"><Input value={day.activities} onChange={(e) => patch({ itinerary: d.itinerary?.map((x, i) => i === index ? { ...x, activities: e.target.value } : x) })} /></Field>
                <Field label="Meals"><Input value={day.meals} onChange={(e) => patch({ itinerary: d.itinerary?.map((x, i) => i === index ? { ...x, meals: e.target.value } : x) })} /></Field>
                <Field label="Accommodation"><Input value={day.accommodation} onChange={(e) => patch({ itinerary: d.itinerary?.map((x, i) => i === index ? { ...x, accommodation: e.target.value } : x) })} /></Field>
                <div className="flex items-end justify-between gap-2"><Field label="Additional notes" className="flex-1"><Input value={day.notes} onChange={(e) => patch({ itinerary: d.itinerary?.map((x, i) => i === index ? { ...x, notes: e.target.value } : x) })} /></Field><Button type="button" variant="ghost" size="icon" className="text-destructive" aria-label={`Remove day ${day.day}`} onClick={() => patch({ itinerary: d.itinerary?.filter((_, i) => i !== index).map((x, i) => ({ ...x, day: i + 1 })) })}><Trash2 className="size-4" /></Button></div>
              </div>
            ))}
            <div className="rounded-md border border-border p-3">
              <Field label="PDF itinerary">
                {d.itineraryPdf ? <div className="flex items-center justify-between gap-2"><button type="button" className="truncate text-sm text-primary underline" onClick={() => { const win = window.open(d.itineraryPdf?.dataUrl, "_blank"); win?.focus(); }}>{d.itineraryPdf.name}</button><Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => patch({ itineraryPdf: null })}>Remove PDF</Button></div> : null}
                <Input type="file" accept="application/pdf" onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (file.type !== "application/pdf") { toast.error("Only PDF files are allowed"); return; }
                  if (file.size > 5 * 1024 * 1024) { toast.error("PDF must be 5 MB or smaller"); return; }
                  const reader = new FileReader();
                  reader.onload = () => patch({ itineraryPdf: { name: file.name, dataUrl: String(reader.result) } });
                  reader.readAsDataURL(file);
                }} />
              </Field>
              <p className="mt-1 text-xs text-muted-foreground">Demo/local PDF preview only; no server storage configured.</p>
            </div>
          </section>
          <div className="flex items-center justify-between gap-4 rounded-lg border border-border px-4 py-3">
            <div>
              <p className="text-sm font-semibold">Visible on the website</p>
              <p className="text-xs text-muted-foreground">Unpublished destinations stay in the CRM as drafts.</p>
            </div>
            <Switch
              checked={d.status === "published"}
              onCheckedChange={(c) => patch({ status: c ? "published" : "draft" })}
              aria-label="Visible on the website"
            />
          </div>
          <Field label="SEO title" htmlFor="d-seo-title">
            <Input id="d-seo-title" value={d.seoTitle} onChange={(e) => patch({ seoTitle: e.target.value })} />
          </Field>
          <Field label="SEO description" htmlFor="d-seo-desc">
            <Textarea id="d-seo-desc" rows={2} value={d.seoDescription} onChange={(e) => patch({ seoDescription: e.target.value })} />
          </Field>
        </div>
        <SheetFooter className="border-t border-border px-6 py-4 sm:justify-end">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save}>{isNew ? "Add destination" : "Save changes"}</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

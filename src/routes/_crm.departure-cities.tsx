import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { MoreHorizontal, Pencil, PlaneTakeoff, Plus, Power, Trash2 } from "lucide-react";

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
} from "@/components/crm/ui";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { nowIso, slugify, uid } from "@/lib/crm/format";
import { crmHead, mergeSearch } from "@/lib/crm/head";
import { listSearchSchema, paginate, sortRows, type ListSearch } from "@/lib/crm/list-search";
import { packagesForCity, removeCity, slugError } from "@/lib/crm/rules";
import { saveDb, useDb } from "@/lib/crm/store";
import type { City } from "@/lib/crm/types";

export const Route = createFileRoute("/_crm/departure-cities")({
  validateSearch: listSearchSchema,
  head: () => crmHead("Departure Cities", "Manage the cities Dream Planet journeys depart from."),
  component: CitiesPage,
});

const blank = (): City => ({ id: "", slug: "", name: "", code: "", landmark: "", image: "", active: true, updatedAt: "" });

function CitiesPage() {
  const db = useDb();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const set = (patch: ListSearch) =>
    void navigate({ to: ".", search: (prev) => mergeSearch(prev, patch), replace: true });
  const [deleting, setDeleting] = useState<City | null>(null);

  const linked = (id: string) => packagesForCity(db.packages, id);
  const q = (search.q ?? "").trim().toLowerCase();
  const filtered = db.cities.filter(
    (c) =>
      (!q || `${c.name} ${c.code} ${c.landmark}`.toLowerCase().includes(q)) &&
      (!search.status || (search.status === "active") === c.active),
  );
  const sorted = sortRows(filtered, search.sort ?? "-packages", (c, key) =>
    key === "packages" ? linked(c.id).length : key === "code" ? c.code : c.name,
  );
  const page = paginate(sorted, search.page);
  const editing = search.view === "new" ? blank() : (db.cities.find((c) => c.id === search.view) ?? null);
  const deletingPackages = deleting ? linked(deleting.id) : [];

  const toggle = (c: City) =>
    saveDb(
      (s) => ({
        ...s,
        cities: s.cities.map((x) => (x.id === c.id ? { ...x, active: !x.active, updatedAt: nowIso() } : x)),
      }),
      c.active ? `${c.name} set to inactive` : `${c.name} set to active`,
    );

  return (
    <div>
      <PageHeader
        title="Departure Cities"
        description="Airports travellers can start from. Packages list the cities they depart from."
      >
        <Button onClick={() => set({ view: "new" })}>
          <Plus className="size-4" />
          Add city
        </Button>
      </PageHeader>

      <Toolbar>
        <SearchInput value={search.q ?? ""} onChange={(v) => set({ q: v })} placeholder="Search cities or airport codes" />
        <FilterSelect
          label="Status"
          value={search.status}
          onChange={(v) => set({ status: v })}
          allLabel="All statuses"
          options={[
            { value: "active", label: "Active" },
            { value: "inactive", label: "Inactive" },
          ]}
        />
      </Toolbar>

      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
        {page.total === 0 ? (
          <EmptyState
            icon={<PlaneTakeoff className="size-5" />}
            title={db.cities.length === 0 ? "No departure cities yet" : "No cities match"}
            description={db.cities.length === 0 ? "Add the first city travellers can depart from." : "Try a different search or status."}
            action={<Button onClick={() => set({ view: "new" })}>Add city</Button>}
          />
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-5">
                    <SortHead label="City" sortKey="name" sort={search.sort} onSort={(sort) => set({ sort })} />
                  </TableHead>
                  <TableHead>
                    <SortHead label="Airport code" sortKey="code" sort={search.sort} onSort={(sort) => set({ sort })} />
                  </TableHead>
                  <TableHead>Landmark</TableHead>
                  <TableHead>
                    <SortHead label="Packages" sortKey="packages" sort={search.sort ?? "-packages"} onSort={(sort) => set({ sort })} />
                  </TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-12 pr-5" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {page.rows.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="pl-5">
                      <button type="button" onClick={() => set({ view: c.id })} className="flex items-center gap-3 text-left">
                        <Thumb src={c.image} alt="" />
                        <span className="min-w-0">
                          <span className="block font-semibold text-foreground">{c.name}</span>
                          <span className="block text-xs text-muted-foreground">/{c.slug}</span>
                        </span>
                      </button>
                    </TableCell>
                    <TableCell>
                      <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-xs font-semibold">{c.code}</span>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{c.landmark || "—"}</TableCell>
                    <TableCell className="tabular-nums">{linked(c.id).length}</TableCell>
                    <TableCell>
                      <StatusBadge tone={c.active ? "success" : "neutral"}>{c.active ? "Active" : "Inactive"}</StatusBadge>
                    </TableCell>
                    <TableCell className="pr-5">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" aria-label={`Actions for ${c.name}`}>
                            <MoreHorizontal className="size-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => set({ view: c.id })}>
                            <Pencil className="size-4" /> Edit
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => toggle(c)}>
                            <Power className="size-4" /> {c.active ? "Set inactive" : "Set active"}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setDeleting(c)}>
                            <Trash2 className="size-4" /> Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Pager current={page.current} pages={page.pages} total={page.total} noun="city" plural="cities" onPage={(p) => set({ page: p })} />
          </>
        )}
      </div>

      {editing ? (
        <CityEditor key={editing.id || "new"} initial={editing} others={db.cities} onClose={() => set({ view: undefined })} />
      ) : null}

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete ${deleting?.name ?? "city"}?`}
        confirmLabel={deletingPackages.length ? "Delete and remove from packages" : "Delete city"}
        description={
          deletingPackages.length ? (
            <div className="space-y-2">
              <p className="font-medium text-destructive">
                Warning: {deletingPackages.length} package{deletingPackages.length === 1 ? " departs" : "s depart"} from this city.
              </p>
              <ul className="list-disc space-y-0.5 pl-5">
                {deletingPackages.map((p) => (
                  <li key={p.id}>{p.title}</li>
                ))}
              </ul>
              <p>Deleting the city also removes it from these packages. This can't be undone.</p>
            </div>
          ) : (
            "No packages depart from this city. This can't be undone."
          )
        }
        onConfirm={() => {
          if (!deleting) return;
          saveDb((s) => removeCity(s, deleting.id), `${deleting.name} deleted`);
          setDeleting(null);
        }}
      />
    </div>
  );
}

function CityEditor({ initial, others, onClose }: { initial: City; others: City[]; onClose: () => void }) {
  const isNew = !initial.id;
  const [c, setC] = useState(initial);
  const [slugTouched, setSlugTouched] = useState(!isNew);
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const patch = (p: Partial<City>) => setC((prev) => ({ ...prev, ...p }));

  const save = () => {
    const code = c.code.trim().toUpperCase();
    const next: Record<string, string | null> = {
      name: c.name.trim() ? null : "City name is required.",
      slug: slugError(c.slug, others, isNew ? null : c.id),
      code: !/^[A-Z]{3}$/.test(code)
        ? "Use the 3-letter airport code, e.g. BOM."
        : others.some((o) => o.code === code && o.id !== c.id)
          ? "This airport code is already in use."
          : null,
    };
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;
    const record: City = { ...c, code, id: isNew ? uid("city") : c.id, updatedAt: nowIso() };
    const ok = saveDb(
      (s) => ({
        ...s,
        cities: isNew ? [...s.cities, record] : s.cities.map((x) => (x.id === record.id ? record : x)),
      }),
      isNew ? `${record.name} added` : `${record.name} saved`,
    );
    if (ok) onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isNew ? "Add departure city" : `Edit ${initial.name}`}</DialogTitle>
          <DialogDescription>Fields marked * are required.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="City name" htmlFor="c-name" required error={errors["name"]}>
            <Input
              id="c-name"
              value={c.name}
              onChange={(e) => patch(slugTouched ? { name: e.target.value } : { name: e.target.value, slug: slugify(e.target.value) })}
            />
          </Field>
          <Field label="Slug" htmlFor="c-slug" required error={errors["slug"]}>
            <Input
              id="c-slug"
              value={c.slug}
              onChange={(e) => {
                setSlugTouched(true);
                patch({ slug: e.target.value });
              }}
            />
          </Field>
          <Field label="Airport code" htmlFor="c-code" required error={errors["code"]}>
            <Input id="c-code" maxLength={3} className="uppercase" value={c.code} onChange={(e) => patch({ code: e.target.value })} />
          </Field>
          <Field label="Landmark" htmlFor="c-landmark" hint="Shown on the city card.">
            <Input id="c-landmark" value={c.landmark} onChange={(e) => patch({ landmark: e.target.value })} />
          </Field>
          <Field label="Image" className="sm:col-span-2">
            <ImageField value={c.image} alt={c.name || "City"} onChange={(image) => patch({ image })} />
          </Field>
          <div className="flex items-center justify-between gap-4 rounded-lg border border-border px-4 py-3 sm:col-span-2">
            <div>
              <p className="text-sm font-semibold">Active</p>
              <p className="text-xs text-muted-foreground">Inactive cities are hidden from the website.</p>
            </div>
            <Switch checked={c.active} onCheckedChange={(active) => patch({ active })} aria-label="Active" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save}>{isNew ? "Add city" : "Save changes"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

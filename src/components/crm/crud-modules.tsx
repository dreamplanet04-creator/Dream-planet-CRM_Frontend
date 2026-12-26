import { useCallback, useEffect, useMemo, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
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
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { CatalogErrorState, CatalogLoading } from "./catalog-status";
import { ConvertEnquiryDialog } from "./enquiry-convert-dialog";
import { EnquiryDetailsSheet } from "./enquiry-details";
import { GalleryField, ImageField, PhotoUploadField } from "./editors";
import { ConfirmDialog, Field, PageHeader, SearchInput, StatusBadge, publishTone } from "./ui";
import { errorMessage, fieldErrors } from "@/lib/crm/api-client";
import {
  useCitiesCatalog,
  useConfirmedClientsCatalog,
  useDestinationsCatalog,
  useEnquiriesCatalog,
  usePackagesCatalog,
  useReviewsCatalog,
} from "@/lib/crm/catalog";
import { formatDate, nowIso, uid } from "@/lib/crm/format";
import { mergeSearch } from "@/lib/crm/head";
import { ENQUIRY_STATUSES, ENQUIRY_TYPES, REVIEW_STATUSES } from "@/lib/crm/types";
import type { ListSearch } from "@/lib/crm/list-search";
import type {
  City,
  Destination,
  Enquiry,
  EnquiryStatus,
  Review,
  ReviewStatus,
  TravelPackage,
} from "@/lib/crm/types";

/**
 * List screens keep their search text, filters and open record in the URL, so
 * dashboard cards, sidebar badges and global search can deep link straight into
 * a filtered view or an open record. Managers can also be rendered on their own,
 * so the same state falls back to component state when nothing is wired up.
 */
export interface ListSearchProps {
  search?: ListSearch | undefined;
  setSearch?: ((patch: ListSearch) => void) | undefined;
}

function useListSearch({ search, setSearch }: ListSearchProps) {
  const [local, setLocal] = useState<ListSearch>({});
  const set = useCallback(
    (patch: ListSearch) => {
      if (setSearch) setSearch(patch);
      else setLocal((prev) => mergeSearch(prev, patch));
    },
    [setSearch],
  );
  return [search ?? local, set] as const;
}

/** Resolves a `view` search param to the record it points at ("new" opens a blank editor). */
function viewing<T>(view: string | undefined, items: T[], matches: (item: T) => boolean): T | null {
  if (!view || view === "new") return null;
  return items.find(matches) ?? null;
}

export function PackagesManager({
  packageId,
  search: searchParam,
  setSearch: setSearchParam,
}: { packageId?: string } & ListSearchProps = {}) {
  const packages = usePackagesCatalog();
  const destinations = useDestinationsCatalog();
  const cities = useCitiesCatalog();
  const [search, setSearch] = useListSearch({ search: searchParam, setSearch: setSearchParam });
  const query = search.q ?? "";
  const status = search.status ?? "all";
  const editing: TravelPackage | "new" | null =
    search.view === "new"
      ? "new"
      : viewing(search.view, packages.items, (p) => p.id === search.view || p.slug === search.view);
  const setEditing = useCallback(
    (next: TravelPackage | "new" | null) =>
      setSearch({ view: next === null ? undefined : next === "new" ? "new" : next.id }),
    [setSearch],
  );
  const [deleting, setDeleting] = useState<TravelPackage | null>(null);
  const [openedId, setOpenedId] = useState<string | null>(null);

  // `/packages/$id` and `/packages/new` open the editor for that package as soon as
  // the catalog has it, matching either the API id or the slug used in public URLs.
  useEffect(() => {
    if (!packageId || openedId === packageId) return;
    if (packageId === "new") {
      setOpenedId(packageId);
      setEditing("new");
      return;
    }
    if (packages.loading) return;
    const match = packages.items.find((p) => p.id === packageId || p.slug === packageId);
    if (!match) return;
    setOpenedId(packageId);
    setEditing(match);
  }, [packageId, openedId, packages.items, packages.loading, setEditing]);
  const missingId =
    packageId &&
    packageId !== "new" &&
    openedId !== packageId &&
    !packages.loading &&
    !packages.error &&
    !packages.items.some((p) => p.id === packageId || p.slug === packageId)
      ? packageId
      : null;
  const filtered = packages.items.filter(
    (p) =>
      `${p.title} ${p.category}`.toLowerCase().includes(query.toLowerCase()) &&
      (status === "all" || p.status === status),
  );
  return (
    <div>
      <PageHeader
        title="Packages"
        description="Manage tour packages and their website relationship data."
      >
        <Button onClick={() => setEditing("new")}>
          <Plus className="size-4" />
          Add package
        </Button>
      </PageHeader>
      {missingId ? (
        <p
          role="alert"
          className="mb-4 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive"
        >
          No package matches â€œ{missingId}â€. It may have been deleted.
        </p>
      ) : null}
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput
          value={query}
          onChange={(value) => setSearch({ q: value })}
          placeholder="Search packages"
        />
        <Select
          value={status}
          onValueChange={(value) => setSearch({ status: value === "all" ? undefined : value })}
        >
          <SelectTrigger aria-label="Package status" className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="published">Published</SelectItem>
            <SelectItem value="draft">Draft</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        {packages.loading ? (
          <CatalogLoading label="packages" />
        ) : packages.error ? (
          <CatalogErrorState
            title="Packages couldn't be loaded"
            message={packages.error}
            onRetry={packages.reload}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Package</TableHead>
                <TableHead>Destination</TableHead>
                <TableHead>Duration</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((p) => {
                const destination = destinations.items.find((d) => d.id === p.destinationId);
                return (
                  <TableRow key={p.id}>
                    <TableCell className="font-semibold">
                      {p.title}
                      <p className="text-xs text-muted-foreground">{p.category}</p>
                    </TableCell>
                    <TableCell>{destination?.name ?? "â€”"}</TableCell>
                    <TableCell>
                      {p.days}D / {p.nights}N
                    </TableCell>
                    <TableCell>
                      <StatusBadge tone={publishTone(p.status)}>{p.status}</StatusBadge>
                    </TableCell>
                    <TableCell>
                      <div className="flex gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Edit ${p.title}`}
                          onClick={() => setEditing(p)}
                        >
                          <Pencil className="size-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Delete ${p.title}`}
                          onClick={() => setDeleting(p)}
                        >
                          <Trash2 className="size-4 text-destructive" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </div>
      {editing ? (
        <PackageEditor
          initial={editing === "new" ? null : editing}
          destinations={destinations.items}
          cities={cities.items}
          usingApi={packages.usingApi}
          onSubmit={async (record) => {
            if (editing !== "new" && editing) await packages.update(record);
            else await packages.create(record);
          }}
          onClose={() => setEditing(null)}
        />
      ) : null}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete ${deleting?.title ?? "package"}?`}
        description="Delete only this package. Linked enquiries and sales records will keep their existing package name."
        confirmLabel="Delete package"
        onConfirm={() => {
          if (!deleting) return;
          const target = deleting;
          setDeleting(null);
          void packages.remove(target.id).catch((error) => {
            toast.error(`Couldn't delete ${target.title}`, { description: errorMessage(error) });
          });
        }}
      />
    </div>
  );
}

function PackageEditor({
  initial,
  destinations,
  cities,
  usingApi,
  onSubmit,
  onClose,
}: {
  initial: TravelPackage | null;
  destinations: Destination[];
  cities: City[];
  usingApi: boolean;
  onSubmit: (record: TravelPackage) => Promise<void>;
  onClose: () => void;
}) {
  const [record, setRecord] = useState<TravelPackage>(
    initial ?? {
      id: "",
      slug: "",
      title: "",
      destinationId: destinations[0]?.id ?? "",
      category: "Family",
      summary: "",
      image: "",
      gallery: [],
      price: 0,
      priceNote: "",
      days: 1,
      nights: 0,
      popularity: 0,
      signature: false,
      highlights: [],
      itinerary: [],
      inclusions: [],
      exclusions: [],
      info: [],
      departureCityIds: [],
      status: "draft",
      visible: true,
      updatedAt: "",
    },
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const patch = (value: Partial<TravelPackage>) =>
    setRecord((current) => ({ ...current, ...value }));
  const save = async () => {
    if (!record.title.trim() || !record.destinationId || record.price < 0 || record.days < 1) {
      setError("Title, destination, valid price, and duration are required.");
      return;
    }
    setError("");
    const slug =
      record.slug ||
      record.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
    const next: TravelPackage = { ...record, id: record.id || slug, slug, updatedAt: nowIso() };
    setSaving(true);
    try {
      await onSubmit(next);
      onClose();
    } catch (caught) {
      const parsed = fieldErrors(
        caught,
        [
          "title",
          "destinationId",
          "price",
          "days",
          "nights",
          "slug",
          "summary",
          "category",
          "priceNote",
        ],
        { destination: "destinationId" },
      );
      setError(parsed.form ?? (Object.values(parsed.fields).join(" ") || errorMessage(caught)));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{initial ? "Edit package" : "Add package"}</DialogTitle>
          <DialogDescription>
            Packages use existing destinations and departure cities.
            {usingApi
              ? " Changes are saved to the Dream Planet API. Itinerary days aren't editable here yet."
              : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Package title" required>
            <Input value={record.title} onChange={(e) => patch({ title: e.target.value })} />
          </Field>
          <Field label="Destination" required>
            <Select
              value={record.destinationId}
              onValueChange={(destinationId) => patch({ destinationId })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {destinations.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Category">
            <Select value={record.category} onValueChange={(category) => patch({ category })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[
                  "Corporate",
                  "Honeymoon",
                  "Family",
                  "Adventure",
                  "Group",
                  "Luxury",
                  "Spiritual",
                ].map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Price">
            <Input
              type="number"
              min="0"
              value={record.price}
              onChange={(e) => patch({ price: Number(e.target.value) })}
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
          <Field label="Price note" className="sm:col-span-2">
            <Input
              value={record.priceNote}
              onChange={(e) => patch({ priceNote: e.target.value })}
            />
          </Field>
          <Field
            label="Main image"
            className="sm:col-span-2"
            hint={
              usingApi
                ? "Required by the API. Pick an image from the media library or upload one from your device."
                : undefined
            }
          >
            <ImageField
              value={record.image}
              alt={record.title || "Package"}
              folder="packages"
              usingApi={usingApi}
              onChange={(image) => patch({ image })}
            />
          </Field>
          <Field label="Gallery" className="sm:col-span-2">
            <GalleryField
              value={record.gallery}
              onChange={(gallery) => patch({ gallery })}
              folder="packages"
              usingApi={usingApi}
            />
          </Field>
          <Field label="Summary" className="sm:col-span-2">
            <Textarea value={record.summary} onChange={(e) => patch({ summary: e.target.value })} />
          </Field>
          <Field label="Highlights (one per line)" className="sm:col-span-2">
            <Textarea
              value={record.highlights.join("\n")}
              onChange={(e) => patch({ highlights: e.target.value.split("\n").filter(Boolean) })}
            />
          </Field>
          <Field label="Inclusions (one per line)" className="sm:col-span-2">
            <Textarea
              value={record.inclusions.join("\n")}
              onChange={(e) => patch({ inclusions: e.target.value.split("\n").filter(Boolean) })}
            />
          </Field>
          <Field label="Exclusions (one per line)" className="sm:col-span-2">
            <Textarea
              value={record.exclusions.join("\n")}
              onChange={(e) => patch({ exclusions: e.target.value.split("\n").filter(Boolean) })}
            />
          </Field>
          <Field label="Departure cities" className="sm:col-span-2">
            <div className="grid gap-2 sm:grid-cols-3">
              {cities.map((city) => (
                <label key={city.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={record.departureCityIds.includes(city.id)}
                    onChange={(e) =>
                      patch({
                        departureCityIds: e.target.checked
                          ? [...record.departureCityIds, city.id]
                          : record.departureCityIds.filter((id) => id !== city.id),
                      })
                    }
                  />
                  {city.name}
                </label>
              ))}
            </div>
          </Field>
          <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2 sm:col-span-2">
            <span className="text-sm font-medium">Published</span>
            <Switch
              checked={record.status === "published"}
              onCheckedChange={(checked) => patch({ status: checked ? "published" : "draft" })}
            />
          </div>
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
            {saving ? "Savingâ€¦" : initial ? "Save package" : "Add package"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function EnquiriesManager({
  search: searchParam,
  setSearch: setSearchParam,
}: ListSearchProps = {}) {
  const enquiries = useEnquiriesCatalog();
  const destinations = useDestinationsCatalog();
  const packages = usePackagesCatalog();
  const cities = useCitiesCatalog();
  // Conversion writes a confirmed client for the enquiry, so it needs that catalog.
  const clients = useConfirmedClientsCatalog();
  const [search, setSearch] = useListSearch({ search: searchParam, setSearch: setSearchParam });
  const query = search.q ?? "";
  const status = search.status ?? "all";
  const editing: Enquiry | "new" | null =
    search.view === "new"
      ? "new"
      : viewing(search.view, enquiries.items, (e) => e.id === search.view);
  const setEditing = (next: Enquiry | "new" | null) =>
    setSearch({ view: next === null ? undefined : next === "new" ? "new" : next.id });
  const [deleting, setDeleting] = useState<Enquiry | null>(null);
  // The read-only details drawer follows the live enquiry, so a status change or
  // conversion refresh is reflected without reopening it.
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const details = detailsId ? (enquiries.items.find((e) => e.id === detailsId) ?? null) : null;
  const filtered = enquiries.items.filter(
    (e) =>
      `${e.name} ${e.phone} ${e.email}`.toLowerCase().includes(query.toLowerCase()) &&
      (status === "all" || e.status === status),
  );
  const updateStatus = (enquiry: Enquiry, next: EnquiryStatus) => {
    void enquiries.setStatus(enquiry.id, next).catch((error) => {
      toast.error(`Couldn't update ${enquiry.name}`, {
        description: errorMessage(error),
      });
    });
  };
  const [convertTarget, setConvertTarget] = useState<{
    enquiry: Enquiry;
    travelPackage: TravelPackage;
  } | null>(null);
  const startConvert = (e: Enquiry) => {
    const phone = e.phone.trim();
    const duplicate = phone
      ? clients.items.find((existing) => existing.phone.trim() === phone)
      : undefined;
    if (duplicate) {
      toast.info("Already confirmed", {
        description: `${duplicate.fullName} is already a confirmed client.`,
      });
      return;
    }
    const pkg = packages.items.find((p) => p.id === e.packageId || p.slug === e.packageId);
    if (!pkg) {
      // Every confirmed client carries a package: its price becomes the booking total
      // and its slug is what the API stores, so a conversion needs one to exist.
      toast.error(`${e.name} isn't linked to a package`, {
        description: "Edit the enquiry, choose a package, then convert it to a confirmed client.",
      });
      return;
    }
    // Confirmed clients require real travel dates, so the admin confirms them
    // before the booking record is created.
    setConvertTarget({ enquiry: e, travelPackage: pkg });
  };
  const performConvert = async (dates: { startDate: string; endDate: string }) => {
    const target = convertTarget;
    if (!target) return;
    const { enquiry: e, travelPackage: pkg } = target;
    const phone = e.phone.trim();
    const destination = destinations.items.find((d) => d.id === e.destinationId);
    // The confirmed client is written before the enquiry changes status: if the API
    // rejects the client, the enquiry stays un-converted instead of losing its lead.
    try {
      await clients.create({
        id: "",
        fullName: e.name,
        phone,
        email: e.email,
        address: "",
        travellers: 1,
        emergencyContact: "",
        packageId: pkg.slug || pkg.id,
        packageName: pkg.title,
        destination: destination?.name ?? "",
        departureCity: "",
        startDate: dates.startDate,
        endDate: dates.endDate,
        days: pkg.days,
        nights: pkg.nights,
        hotel: "",
        transport: "",
        pickup: "",
        inclusions: pkg.inclusions.join(", "),
        exclusions: pkg.exclusions.join(", "),
        specialInstructions: "",
        notes: e.message,
        totalAmount: pkg.price,
        advanceReceived: 0,
        remainingAmount: pkg.price,
        paymentStatus: "Pending",
        documents: [],
      });
      await enquiries.setStatus(e.id, "Converted");
      setConvertTarget(null);
      toast.success(`${e.name} converted`, {
        description: "The confirmed client is ready for payments and documents.",
      });
    } catch (error) {
      toast.error(`Couldn't convert ${e.name}`, { description: errorMessage(error) });
      // The dialog stays open so the admin can fix the dates or other details.
      throw error;
    }
  };
  return (
    <div>
      <PageHeader title="Enquiries" description="Manage website and manual enquiry records.">
        <Button onClick={() => setEditing("new")}>
          <Plus className="size-4" />
          Add enquiry
        </Button>
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput
          value={query}
          onChange={(value) => setSearch({ q: value })}
          placeholder="Search enquiries"
        />
        <Select
          value={status}
          onValueChange={(value) => setSearch({ status: value === "all" ? undefined : value })}
        >
          <SelectTrigger aria-label="Enquiry status" className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {ENQUIRY_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        {enquiries.loading ? (
          <CatalogLoading label="enquiries" />
        ) : enquiries.error ? (
          <CatalogErrorState
            title="Enquiries couldn't be loaded"
            message={enquiries.error}
            onRetry={enquiries.reload}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Customer</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Submitted</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-sm text-muted-foreground">
                    No enquiries match this view.
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((e) => (
                  <TableRow
                    key={e.id}
                    tabIndex={0}
                    onClick={(event) => {
                      // Buttons and the status select keep their own click behaviour.
                      const target = event.target as HTMLElement | null;
                      if (
                        target?.closest(
                          "button, a, input, select, textarea, [role='combobox'], [data-row-action]",
                        )
                      ) {
                        return;
                      }
                      setDetailsId(e.id);
                    }}
                    onKeyDown={(event) => {
                      if (event.target !== event.currentTarget) return;
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        setDetailsId(e.id);
                      }
                    }}
                    title={`View enquiry details for ${e.name}`}
                    className="cursor-pointer transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    <TableCell className="font-semibold">
                      {e.name}
                      <p className="text-xs text-muted-foreground">{e.phone}</p>
                    </TableCell>
                    <TableCell>{e.type}</TableCell>
                    <TableCell onClick={(event) => event.stopPropagation()}>
                      <Select
                        value={e.status}
                        onValueChange={(value) => updateStatus(e, value as EnquiryStatus)}
                      >
                        <SelectTrigger className="w-36" aria-label={`Status for ${e.name}`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {ENQUIRY_STATUSES.map((s) => (
                            <SelectItem key={s} value={s}>
                              {s}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell>{e.submittedAt.slice(0, 10)}</TableCell>
                    <TableCell onClick={(event) => event.stopPropagation()}>
                      <div className="flex gap-1">
                        <Button variant="ghost" size="sm" onClick={() => setEditing(e)}>
                          Edit
                        </Button>
                        {e.status !== "Converted" ? (
                          <Button variant="ghost" size="sm" onClick={() => startConvert(e)}>
                            Convert
                          </Button>
                        ) : null}
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-destructive"
                          onClick={() => setDeleting(e)}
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
        <EnquiryEditor
          initial={editing === "new" ? null : editing}
          destinations={destinations.items}
          packages={packages.items}
          usingApi={enquiries.usingApi}
          onSubmit={async (record) => {
            if (editing !== "new" && editing) await enquiries.update(record);
            else await enquiries.create(record);
          }}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {details ? (
        <EnquiryDetailsSheet
          enquiry={details}
          destinations={destinations.items}
          packages={packages.items}
          cities={cities.items}
          onOpenChange={(open) => !open && setDetailsId(null)}
          onEdit={(enquiry) => {
            setDetailsId(null);
            setEditing(enquiry);
          }}
          onDelete={(enquiry) => {
            setDetailsId(null);
            setDeleting(enquiry);
          }}
          onConvert={(enquiry) => {
            setDetailsId(null);
            startConvert(enquiry);
          }}
          onStatusChange={updateStatus}
        />
      ) : null}
      {convertTarget ? (
        <ConvertEnquiryDialog
          enquiry={convertTarget.enquiry}
          travelPackage={convertTarget.travelPackage}
          onConvert={performConvert}
          onClose={() => setConvertTarget(null)}
        />
      ) : null}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete ${deleting?.name ?? "enquiry"}?`}
        description="This removes the enquiry record. Confirmed client records remain unchanged."
        confirmLabel="Delete enquiry"
        onConfirm={() => {
          if (!deleting) return;
          const target = deleting;
          setDeleting(null);
          void enquiries.remove(target.id).catch((error) => {
            toast.error(`Couldn't delete ${target.name}`, { description: errorMessage(error) });
          });
        }}
      />
    </div>
  );
}

function EnquiryEditor({
  initial,
  destinations,
  packages,
  usingApi,
  onSubmit,
  onClose,
}: {
  initial: Enquiry | null;
  destinations: Destination[];
  packages: TravelPackage[];
  usingApi: boolean;
  onSubmit: (record: Enquiry) => Promise<void>;
  onClose: () => void;
}) {
  const [record, setRecord] = useState<Enquiry>(
    initial
      ? {
          ...initial,
          // Records saved before custom destinations existed may lack these fields.
          customDestination: initial.customDestination ?? "",
          departureCityId: initial.departureCityId ?? "",
        }
      : {
          id: "",
          sample: false,
          type: "Custom trip",
          name: "",
          phone: "",
          email: "",
          destinationId: "",
          customDestination: "",
          packageId: "",
          departureCityId: "",
          submittedAt: usingApi ? "" : nowIso(),
          status: "New",
          fields: [],
          message: "",
          notes: [],
          followUpDate: "",
        },
  );
  const [noteDraft, setNoteDraft] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const patch = (value: Partial<Enquiry>) => setRecord((current) => ({ ...current, ...value }));
  const addNote = () => {
    const text = noteDraft.trim();
    if (!text) return;
    patch({ notes: [...record.notes, { id: uid("note"), text, at: nowIso() }] });
    setNoteDraft("");
  };
  const save = async () => {
    if (!record.name.trim() || !record.phone.trim()) {
      setError("Customer name and phone number are required.");
      return;
    }
    setError("");
    setSaving(true);
    try {
      await onSubmit(record);
      onClose();
    } catch (caught) {
      const parsed = fieldErrors(caught, [
        "type",
        "name",
        "phone",
        "email",
        "destinationId",
        "customDestination",
        "packageId",
        "status",
        "message",
        "followUpDate",
        "notes",
        "fields",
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
          <DialogTitle>{initial ? "Edit enquiry" : "Add enquiry"}</DialogTitle>
          <DialogDescription>
            Customer and follow-up details.
            {usingApi ? " Changes are saved to the Dream Planet API." : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" required>
            <Input value={record.name} onChange={(e) => patch({ name: e.target.value })} />
          </Field>
          <Field label="Phone" required>
            <Input value={record.phone} onChange={(e) => patch({ phone: e.target.value })} />
          </Field>
          <Field label="Email">
            <Input
              type="email"
              value={record.email}
              onChange={(e) => patch({ email: e.target.value })}
            />
          </Field>
          <Field label="Enquiry type">
            <Select
              value={record.type}
              onValueChange={(type) => patch({ type: type as Enquiry["type"] })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ENQUIRY_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>
                    {type}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Destination">
            <Select
              value={record.destinationId || "__none"}
              onValueChange={(destinationId) =>
                patch({
                  destinationId: destinationId === "__none" ? "" : destinationId,
                  // A listed destination and a manual one are mutually exclusive.
                  customDestination: "",
                })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none">No destination</SelectItem>
                {destinations.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field
            label="Custom destination"
            hint="For destinations not listed above. Editing this clears the listed destination."
          >
            <Input
              value={record.customDestination ?? ""}
              onChange={(e) =>
                patch({
                  customDestination: e.target.value,
                  destinationId: e.target.value.trim() ? "" : record.destinationId,
                })
              }
              placeholder="e.g. Japan, Singapore, Vietnam"
              maxLength={120}
            />
          </Field>
          <Field label="Status">
            <Select
              value={record.status}
              onValueChange={(status) => patch({ status: status as EnquiryStatus })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ENQUIRY_STATUSES.map((status) => (
                  <SelectItem key={status} value={status}>
                    {status}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Follow-up date">
            <Input
              type="date"
              value={record.followUpDate}
              onChange={(e) => patch({ followUpDate: e.target.value })}
            />
          </Field>
          <Field label="Package">
            <Select
              value={record.packageId || "__none"}
              onValueChange={(packageId) =>
                patch({ packageId: packageId === "__none" ? "" : packageId })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none">No package</SelectItem>
                {packages.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Message" className="sm:col-span-2">
            <Textarea value={record.message} onChange={(e) => patch({ message: e.target.value })} />
          </Field>
          <Field
            label="Internal notes"
            className="sm:col-span-2"
            hint="Only visible to the CRM team. Notes are saved with the enquiry."
          >
            {record.notes.length > 0 ? (
              <ul className="mb-2 space-y-1.5">
                {record.notes.map((note) => (
                  <li
                    key={note.id}
                    className="flex items-start justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="break-words">{note.text}</p>
                      <p className="text-xs text-muted-foreground">
                        {note.at.slice(0, 16).replace("T", " ")}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-destructive"
                      onClick={() =>
                        patch({ notes: record.notes.filter((item) => item.id !== note.id) })
                      }
                    >
                      Remove
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="flex gap-2">
              <Input
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="Add a note"
                aria-label="Add a note"
              />
              <Button
                type="button"
                variant="outline"
                onClick={addNote}
                disabled={!noteDraft.trim()}
              >
                Add note
              </Button>
            </div>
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
            {saving ? "Savingâ€¦" : initial ? "Save enquiry" : "Add enquiry"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const reviewStatusLabels: Record<ReviewStatus, string> = {
  pending: "Pending",
  published: "Published",
  rejected: "Rejected",
};

export function ReviewsManager({
  search: searchParam,
  setSearch: setSearchParam,
}: ListSearchProps = {}) {
  const reviews = useReviewsCatalog();
  const destinations = useDestinationsCatalog();
  const [search, setSearch] = useListSearch({ search: searchParam, setSearch: setSearchParam });
  const query = search.q ?? "";
  const status = search.status ?? "all";
  const editing: Review | "new" | null =
    search.view === "new"
      ? "new"
      : viewing(search.view, reviews.items, (r) => r.id === search.view);
  const setEditing = (next: Review | "new" | null) =>
    setSearch({ view: next === null ? undefined : next === "new" ? "new" : next.id });
  const [deleting, setDeleting] = useState<Review | null>(null);
  const filtered = reviews.items.filter(
    (r) =>
      `${r.name} ${r.title} ${r.text} ${r.customDestination ?? ""}`
        .toLowerCase()
        .includes(query.toLowerCase()) &&
      (status === "all" || r.status === status),
  );
  const moderate = (review: Review, next: ReviewStatus) => {
    void reviews.setStatus(review.id, next).catch((error) => {
      toast.error(`Couldn't update ${review.name}`, { description: errorMessage(error) });
    });
  };
  const feature = (review: Review) => {
    void reviews.setFeatured(review.id, !review.featured).catch((error) => {
      toast.error(`Couldn't update ${review.name}`, { description: errorMessage(error) });
    });
  };
  const destinationName = (review: Review) => {
    const custom = (review.customDestination ?? "").trim();
    if (custom) return `${custom} (custom)`;
    return (
      destinations.items.find((destination) => destination.id === review.destinationId)?.name ??
      (review.destinationId || "No destination")
    );
  };
  return (
    <div>
      <PageHeader title="Reviews" description="Moderate and feature traveller reviews.">
        <Button onClick={() => setEditing("new")}>
          <Plus className="size-4" />
          Add review
        </Button>
      </PageHeader>
      <div className="mb-4 flex gap-2">
        <SearchInput
          value={query}
          onChange={(value) => setSearch({ q: value })}
          placeholder="Search reviews"
        />
        <Select
          value={status}
          onValueChange={(value) => setSearch({ status: value === "all" ? undefined : value })}
        >
          <SelectTrigger aria-label="Review status" className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {REVIEW_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {reviewStatusLabels[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        {reviews.loading ? (
          <CatalogLoading label="reviews" />
        ) : reviews.error ? (
          <CatalogErrorState
            title="Reviews couldn't be loaded"
            message={reviews.error}
            onRetry={reviews.reload}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Reviewer</TableHead>
                <TableHead>Review</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="text-center text-sm text-muted-foreground">
                    No reviews match this view.
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-semibold">
                      {r.name}
                      <p className="text-xs font-normal text-muted-foreground">
                        {r.rating}/5 · {destinationName(r)} · submitted {formatDate(r.createdAt)}
                      </p>
                      {r.images.length > 0 ? (
                        <p className="text-xs font-normal text-muted-foreground">
                          {r.images.length} photo{r.images.length === 1 ? "" : "s"}
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <p className="max-w-md truncate">{r.title}</p>
                      <p className="max-w-md truncate text-xs text-muted-foreground">{r.text}</p>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        <StatusBadge
                          tone={
                            r.status === "published"
                              ? "success"
                              : r.status === "pending"
                                ? "warning"
                                : "danger"
                          }
                        >
                          {r.status}
                        </StatusBadge>
                        {r.featured ? <StatusBadge tone="info">featured</StatusBadge> : null}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        <Button variant="ghost" size="sm" onClick={() => setEditing(r)}>
                          Edit
                        </Button>
                        {r.status !== "published" ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => moderate(r, "published")}
                          >
                            Approve
                          </Button>
                        ) : null}
                        {r.status !== "rejected" ? (
                          <Button variant="ghost" size="sm" onClick={() => moderate(r, "rejected")}>
                            Reject
                          </Button>
                        ) : null}
                        <Button variant="ghost" size="sm" onClick={() => feature(r)}>
                          {r.featured ? "Unfeature" : "Feature"}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-destructive"
                          onClick={() => setDeleting(r)}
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
        <ReviewEditor
          initial={editing === "new" ? null : editing}
          destinations={destinations.items}
          usingApi={reviews.usingApi}
          onSubmit={async (record, options) => {
            if (editing !== "new" && editing) await reviews.update(record, options);
            else await reviews.create(record);
          }}
          onClose={() => setEditing(null)}
        />
      ) : null}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete review from ${deleting?.name ?? "customer"}?`}
        description={
          reviews.usingApi
            ? "This removes the review from the website and the CRM."
            : "This removes the demo review."
        }
        confirmLabel="Delete review"
        onConfirm={() => {
          if (!deleting) return;
          const target = deleting;
          setDeleting(null);
          void reviews.remove(target.id).catch((error) => {
            toast.error(`Couldn't delete ${target.name}`, { description: errorMessage(error) });
          });
        }}
      />
    </div>
  );
}

function ReviewEditor({
  initial,
  destinations,
  usingApi,
  onSubmit,
  onClose,
}: {
  initial: Review | null;
  destinations: Destination[];
  usingApi: boolean;
  onSubmit: (record: Review, options: { includeImages: boolean }) => Promise<void>;
  onClose: () => void;
}) {
  const [record, setRecord] = useState<Review>(
    initial
      ? {
          ...initial,
          // Reviews saved before custom destinations existed may lack this field.
          customDestination: initial.customDestination ?? "",
        }
      : {
          id: "",
          name: "",
          rating: 5,
          title: "",
          text: "",
          destinationId: destinations[0]?.id ?? "",
          customDestination: "",
          images: [],
          createdAt: usingApi ? "" : nowIso(),
          status: "pending",
          featured: false,
        },
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  // Photos are only sent when the admin changed them, so an edit can never drop a
  // media key the media library didn't resolve.
  const [photosChanged, setPhotosChanged] = useState(false);
  const patch = (value: Partial<Review>) => setRecord((current) => ({ ...current, ...value }));
  const patchPhotos = (images: string[]) => {
    setPhotosChanged(true);
    patch({ images });
  };
  const save = async () => {
    if (!record.name.trim() || !record.title.trim() || !record.text.trim()) {
      setError("Name, title, and review text are required.");
      return;
    }
    const customDestination = (record.customDestination ?? "").trim();
    if (usingApi && record.destinationId.trim() && customDestination) {
      setError("Choose either a listed destination or a custom destination, not both.");
      return;
    }
    if (usingApi && !record.destinationId.trim() && !customDestination) {
      setError("Choose the destination this review belongs to, or enter a custom destination.");
      return;
    }
    setError("");
    setSaving(true);
    try {
      await onSubmit(record, { includeImages: photosChanged });
      onClose();
    } catch (caught) {
      const parsed = fieldErrors(caught, [
        "name",
        "rating",
        "title",
        "text",
        "destinationId",
        "customDestination",
        "images",
        "status",
        "featured",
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
          <DialogTitle>{initial ? "Edit review" : "Add review"}</DialogTitle>
          <DialogDescription>
            Traveller details, rating, photos and moderation status.
            {usingApi ? " Changes are saved to the Dream Planet API." : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Reviewer name" required>
            <Input value={record.name} onChange={(e) => patch({ name: e.target.value })} />
          </Field>
          <Field label="Rating">
            <Select
              value={String(record.rating)}
              onValueChange={(rating) => patch({ rating: Number(rating) })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[1, 2, 3, 4, 5].map((r) => (
                  <SelectItem key={r} value={String(r)}>
                    {r} star
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Destination">
            <Select
              value={record.destinationId || "__none"}
              onValueChange={(destinationId) =>
                patch({
                  destinationId: destinationId === "__none" ? "" : destinationId,
                  // A listed destination and a manual one are mutually exclusive.
                  customDestination: "",
                })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none">No destination</SelectItem>
                {destinations.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field
            label="Custom destination"
            hint="For trips not listed above. Editing this clears the listed destination."
          >
            <Input
              value={record.customDestination ?? ""}
              onChange={(e) =>
                patch({
                  customDestination: e.target.value,
                  destinationId: e.target.value.trim() ? "" : record.destinationId,
                })
              }
              placeholder="e.g. Japan, Singapore, Vietnam"
              maxLength={120}
            />
          </Field>
          <Field label="Status">
            <Select
              value={record.status}
              onValueChange={(status) => patch({ status: status as ReviewStatus })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {REVIEW_STATUSES.map((status) => (
                  <SelectItem key={status} value={status}>
                    {reviewStatusLabels[status]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Title" className="sm:col-span-2">
            <Input value={record.title} onChange={(e) => patch({ title: e.target.value })} />
          </Field>
          <Field label="Review text" className="sm:col-span-2">
            <Textarea value={record.text} onChange={(e) => patch({ text: e.target.value })} />
          </Field>
          <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2 sm:col-span-2">
            <span className="text-sm font-medium">Featured</span>
            <Switch checked={record.featured} onCheckedChange={(featured) => patch({ featured })} />
          </div>
          <Field label="Photos" className="sm:col-span-2">
            <PhotoUploadField
              value={record.images}
              onChange={patchPhotos}
              folder="reviews"
              usingApi={usingApi}
              inputLabel="Upload review photos"
            />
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
            {saving ? "Savingâ€¦" : initial ? "Save review" : "Add review"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

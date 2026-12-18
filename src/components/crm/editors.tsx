import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ImageIcon, ImagePlus, Plus, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { isPdfMediaRecord, useMediaLibrary } from "@/lib/crm/media";
import { cn } from "@/lib/utils";

import { RemoteImage, SearchInput } from "./ui";

function move<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  if (item === undefined) return list;
  next.splice(to, 0, item);
  return next;
}

function RowTools({
  index,
  count,
  onMove,
  onRemove,
  label,
}: {
  index: number;
  count: number;
  onMove?: (to: number) => void;
  onRemove?: () => void;
  label: string;
}) {
  return (
    <div className="flex shrink-0 items-center">
      {onMove ? (
        <>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8"
            disabled={index === 0}
            onClick={() => onMove(index - 1)}
            aria-label={`Move ${label} up`}
          >
            <ArrowUp className="size-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8"
            disabled={index === count - 1}
            onClick={() => onMove(index + 1)}
            aria-label={`Move ${label} down`}
          >
            <ArrowDown className="size-4" />
          </Button>
        </>
      ) : null}
      {onRemove ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8 text-muted-foreground hover:text-destructive"
          onClick={onRemove}
          aria-label={`Remove ${label}`}
        >
          <Trash2 className="size-4" />
        </Button>
      ) : null}
    </div>
  );
}

/** Add, edit, remove and reorder a list of short text items. */
export function StringListEditor({
  items,
  onChange,
  placeholder,
  addLabel,
  noun,
}: {
  items: string[];
  onChange: (items: string[]) => void;
  placeholder: string;
  addLabel: string;
  noun: string;
}) {
  return (
    <div className="space-y-2">
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
          Nothing added yet.
        </p>
      ) : null}
      {items.map((item, i) => (
        <div key={i} className="flex items-center gap-2">
          <span className="w-5 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
            {i + 1}
          </span>
          <Input
            value={item}
            placeholder={placeholder}
            aria-label={`${noun} ${i + 1}`}
            onChange={(e) => onChange(items.map((x, j) => (j === i ? e.target.value : x)))}
          />
          <RowTools
            index={i}
            count={items.length}
            label={`${noun} ${i + 1}`}
            onMove={(to) => onChange(move(items, i, to))}
            onRemove={() => onChange(items.filter((_, j) => j !== i))}
          />
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" onClick={() => onChange([...items, ""])}>
        <Plus className="size-4" />
        {addLabel}
      </Button>
    </div>
  );
}

/** Title + text pairs (itinerary days, cards, FAQs, offers). */
export function PairListEditor({
  items,
  onChange,
  labels,
  noun,
  canAddRemove,
  canReorder,
  numbered,
}: {
  items: { title: string; text: string }[];
  onChange: (items: { title: string; text: string }[]) => void;
  labels: string[];
  noun: string;
  canAddRemove: boolean;
  canReorder: boolean;
  numbered?: boolean;
}) {
  const [titleLabel = "Title", textLabel = "Text"] = labels;
  return (
    <div className="space-y-3">
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
          Nothing added yet.
        </p>
      ) : null}
      {items.map((item, i) => (
        <div key={i} className="rounded-lg border border-border bg-background/60 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {numbered ? `${noun} ${i + 1}` : `${noun} ${i + 1} of ${items.length}`}
            </span>
            {canAddRemove || canReorder ? (
              <RowTools
                index={i}
                count={items.length}
                label={`${noun} ${i + 1}`}
                {...(canReorder ? { onMove: (to: number) => onChange(move(items, i, to)) } : {})}
                {...(canAddRemove
                  ? { onRemove: () => onChange(items.filter((_, j) => j !== i)) }
                  : {})}
              />
            ) : null}
          </div>
          <div className="space-y-2">
            <Input
              value={item.title}
              placeholder={titleLabel}
              aria-label={`${noun} ${i + 1} ${titleLabel}`}
              onChange={(e) =>
                onChange(items.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))
              }
            />
            <Textarea
              value={item.text}
              rows={2}
              placeholder={textLabel}
              aria-label={`${noun} ${i + 1} ${textLabel}`}
              onChange={(e) =>
                onChange(items.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))
              }
            />
          </div>
        </div>
      ))}
      {canAddRemove ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onChange([...items, { title: "", text: "" }])}
        >
          <Plus className="size-4" />
          Add {noun.toLowerCase()}
        </Button>
      ) : null}
    </div>
  );
}

/**
 * Pick an image from the Cloudflare R2 media library. Choices come from the
 * backend `/crm/media` records, so only R2-hosted images can be selected.
 */
export function MediaPickerDialog({
  open,
  onOpenChange,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (url: string) => void;
}) {
  const media = useMediaLibrary();
  const [q, setQ] = useState("");
  const available = useMemo(
    () =>
      media.records.filter(
        (record) =>
          typeof record.url === "string" && record.url.length > 0 && !isPdfMediaRecord(record),
      ),
    [media.records],
  );
  const shown = useMemo(() => {
    const query = q.trim().toLowerCase();
    return available.filter((record) =>
      `${record.key} ${record.objectKey}`.toLowerCase().includes(query),
    );
  }, [available, q]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Select an image</DialogTitle>
          <DialogDescription>
            Choose an image stored in Cloudflare R2. New files must be uploaded through the secure
            backend R2 upload flow; the CRM never keeps image files in the browser.
          </DialogDescription>
        </DialogHeader>
        <SearchInput value={q} onChange={setQ} placeholder="Search by media key or object key" />
        {media.error ? (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-4 text-center">
            <p role="alert" className="text-sm font-medium text-destructive">
              Couldn't load the R2 media library: {media.error}
            </p>
            <Button type="button" variant="outline" size="sm" onClick={media.reload}>
              Retry
            </Button>
          </div>
        ) : media.loading ? (
          <p role="status" className="py-10 text-center text-sm text-muted-foreground">
            Loading R2 media…
          </p>
        ) : (
          <div className="grid max-h-[55vh] grid-cols-2 gap-3 overflow-y-auto pr-1 sm:grid-cols-4">
            {shown.map((record) => (
              <button
                key={record.key}
                type="button"
                onClick={() => {
                  onSelect(record.url ?? "");
                  onOpenChange(false);
                }}
                className="group overflow-hidden rounded-lg border border-border bg-card text-left transition hover:border-primary focus-visible:outline-2 focus-visible:outline-ring"
              >
                <RemoteImage
                  src={record.url ?? ""}
                  alt={record.key}
                  className="aspect-4/3 w-full bg-muted object-cover"
                />
                <span className="block truncate px-2 py-1.5 text-xs text-muted-foreground group-hover:text-foreground">
                  {record.key}
                </span>
              </button>
            ))}
            {shown.length === 0 ? (
              <p className="col-span-full py-10 text-center text-sm text-muted-foreground">
                No R2 media matches “{q}”.
              </p>
            ) : null}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function ImageField({
  value,
  onChange,
  alt,
}: {
  value: string;
  onChange: (url: string) => void;
  alt: string;
}) {
  const [open, setOpen] = useState(false);
  const placeholder = (
    <div className="flex aspect-video w-full items-center justify-center rounded-lg border border-dashed border-border bg-muted text-muted-foreground sm:w-56">
      <ImageIcon className="size-6" />
    </div>
  );
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <RemoteImage
        src={value}
        alt={alt}
        className="aspect-video w-full rounded-lg border border-border bg-muted object-cover sm:w-56"
        fallback={placeholder}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
          <ImagePlus className="size-4" />
          {value ? "Change image" : "Choose image"}
        </Button>
        {value ? (
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange("")}>
            Remove
          </Button>
        ) : null}
      </div>
      <MediaPickerDialog open={open} onOpenChange={setOpen} onSelect={onChange} />
    </div>
  );
}

/** Several images with previews, add, remove and reorder. */
export function GalleryField({
  value,
  onChange,
}: {
  value: string[];
  onChange: (urls: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {value.map((url, i) => (
          <div
            key={`${url}-${i}`}
            className="overflow-hidden rounded-lg border border-border bg-card"
          >
            <RemoteImage
              src={url}
              alt={`Image ${i + 1}`}
              className="aspect-4/3 w-full bg-muted object-cover"
            />
            <div className="flex items-center justify-between px-1 py-0.5">
              <span className="pl-1.5 text-xs text-muted-foreground">{i + 1}</span>
              <RowTools
                index={i}
                count={value.length}
                label={`image ${i + 1}`}
                onMove={(to) => onChange(move(value, i, to))}
                onRemove={() => onChange(value.filter((_, j) => j !== i))}
              />
            </div>
          </div>
        ))}
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex aspect-4/3 flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-border text-sm text-muted-foreground transition hover:border-primary hover:text-primary"
        >
          <ImagePlus className="size-5" />
          Add image
        </button>
      </div>
      <MediaPickerDialog
        open={open}
        onOpenChange={setOpen}
        onSelect={(url) => onChange([...value, url])}
      />
    </div>
  );
}

export function CheckList({
  options,
  value,
  onChange,
  columns = "sm:grid-cols-2",
}: {
  options: { id: string; label: string; hint?: string }[];
  value: string[];
  onChange: (ids: string[]) => void;
  columns?: string;
}) {
  return (
    <div className={cn("grid gap-2", columns)}>
      {options.map((o) => {
        const checked = value.includes(o.id);
        return (
          <label
            key={o.id}
            className={cn(
              "flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-sm transition",
              checked ? "border-primary/50 bg-accent/60" : "border-border hover:bg-muted/60",
            )}
          >
            <Checkbox
              checked={checked}
              onCheckedChange={(c) =>
                onChange(c === true ? [...value, o.id] : value.filter((id) => id !== o.id))
              }
            />
            <span className="min-w-0 flex-1 truncate font-medium text-foreground">{o.label}</span>
            {o.hint ? (
              <span className="shrink-0 text-xs text-muted-foreground">{o.hint}</span>
            ) : null}
          </label>
        );
      })}
    </div>
  );
}

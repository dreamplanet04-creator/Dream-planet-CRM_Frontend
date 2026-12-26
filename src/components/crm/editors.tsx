import { useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ImageIcon, ImagePlus, Plus, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";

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
import { errorMessage } from "@/lib/crm/api-client";
import {
  isPdfMediaRecord,
  MAX_IMAGE_UPLOAD_BYTES,
  refreshMediaLibrary,
  uploadMedia,
  useMediaLibrary,
} from "@/lib/crm/media";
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
            Choose an image stored in Cloudflare R2, or use “Upload from device” to add a new one.
            Uploads go through the secure backend R2 flow and join this library; the CRM never keeps
            image files in the browser.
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

/**
 * Uploads image files straight to Cloudflare R2 through the backend media API.
 * Every upload becomes a media library record, so the image is reusable from
 * the Media Library (and `images` fields keep only its media key on save).
 */
function useImageUpload(folder: string, onUploaded: (urls: string[]) => void) {
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const uploadFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setError(null);
    setUploading(true);
    setProgress(0);
    const uploaded: string[] = [];
    try {
      for (const [index, file] of files.entries()) {
        const record = await uploadMedia(file, {
          kind: "image",
          folder,
          onProgress: (percent) =>
            setProgress(Math.round(((index + percent / 100) / files.length) * 100)),
        });
        if (!record.url) {
          // Without a public R2 URL the media key can't be resolved back on save.
          setError("Cloudflare R2 has no public URL configured for this image.");
          break;
        }
        uploaded.push(record.url);
      }
    } catch (uploadError) {
      setError(errorMessage(uploadError));
    } finally {
      if (uploaded.length > 0) {
        // Fresh media records resolve these R2 URLs back to media keys.
        await refreshMediaLibrary().catch(() => undefined);
        onUploaded(uploaded);
        toast.success(
          uploaded.length === 1
            ? "Image uploaded to Cloudflare R2"
            : `${uploaded.length} images uploaded to Cloudflare R2`,
          { description: "Stored in R2 and added to the media library." },
        );
      }
      setUploading(false);
      setProgress(null);
    }
  };

  return { uploading, progress, error, uploadFiles };
}

/** Opens the device file picker; the hidden input keeps the button styling. */
function ImageUploadControl({
  label,
  inputLabel,
  multiple = false,
  uploading,
  onFiles,
}: {
  label: string;
  inputLabel: string;
  multiple?: boolean;
  uploading: boolean;
  onFiles: (files: File[]) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={uploading}
        onClick={() => inputRef.current?.click()}
      >
        <Upload className="size-4" />
        {uploading ? "Uploading…" : label}
      </Button>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple={multiple}
        tabIndex={-1}
        className="hidden"
        aria-label={inputLabel}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (files.length > 0) onFiles(files);
        }}
      />
    </>
  );
}

/** Progress and failure text for a device image upload. */
function ImageUploadStatus({
  uploading,
  progress,
  error,
  label,
}: {
  uploading: boolean;
  progress: number | null;
  error: string | null;
  /** Status text shown while the bytes are on their way to R2. */
  label: string;
}) {
  if (uploading) {
    return (
      <p role="status" className="text-xs text-muted-foreground">
        {label}… {progress ?? 0}%
      </p>
    );
  }
  if (error) {
    return (
      <p role="alert" className="text-xs font-medium text-destructive">
        {error}
      </p>
    );
  }
  return null;
}

export function ImageField({
  value,
  onChange,
  alt,
  folder,
  usingApi,
}: {
  value: string;
  onChange: (url: string) => void;
  alt: string;
  /** Logical R2 folder the backend stores device uploads in (e.g. `destinations`). */
  folder: string;
  /** Uploads need the Dream Planet API with an admin sign-in. */
  usingApi: boolean;
}) {
  const [open, setOpen] = useState(false);
  const upload = useImageUpload(folder, (urls) => {
    const [url] = urls;
    if (url) onChange(url);
  });
  const placeholder = (
    <div className="flex aspect-video w-full items-center justify-center rounded-lg border border-dashed border-border bg-muted text-muted-foreground sm:w-56">
      <ImageIcon className="size-6" />
    </div>
  );
  return (
    <div className="space-y-2">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <RemoteImage
          src={value}
          alt={alt}
          className="aspect-video w-full rounded-lg border border-border bg-muted object-cover sm:w-56"
          fallback={placeholder}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
            <ImagePlus className="size-4" />
            {value ? "Change image" : "Choose image"}
          </Button>
          {usingApi ? (
            <ImageUploadControl
              label="Upload from device"
              inputLabel="Upload image from device"
              uploading={upload.uploading}
              onFiles={(files) => void upload.uploadFiles(files)}
            />
          ) : null}
          {value ? (
            <Button type="button" variant="ghost" size="sm" onClick={() => onChange("")}>
              Remove
            </Button>
          ) : null}
        </div>
      </div>
      <ImageUploadStatus
        uploading={upload.uploading}
        progress={upload.progress}
        error={upload.error}
        label="Uploading image to Cloudflare R2"
      />
      <MediaPickerDialog open={open} onOpenChange={setOpen} onSelect={onChange} />
    </div>
  );
}

/** Several images with previews, add, remove and reorder. */
export function GalleryField({
  value,
  onChange,
  folder,
  usingApi,
}: {
  value: string[];
  onChange: (urls: string[]) => void;
  /** Logical R2 folder the backend stores device uploads in (e.g. `packages`). */
  folder: string;
  /** Uploads need the Dream Planet API with an admin sign-in. */
  usingApi: boolean;
}) {
  const [open, setOpen] = useState(false);
  const upload = useImageUpload(folder, (urls) => onChange([...value, ...urls]));
  return (
    <div className="space-y-2">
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
      {usingApi ? (
        <div className="flex flex-wrap items-center gap-2">
          <ImageUploadControl
            label="Upload from device"
            inputLabel="Upload gallery images from device"
            multiple
            uploading={upload.uploading}
            onFiles={(files) => void upload.uploadFiles(files)}
          />
        </div>
      ) : null}
      <ImageUploadStatus
        uploading={upload.uploading}
        progress={upload.progress}
        error={upload.error}
        label="Uploading images to Cloudflare R2"
      />
      <MediaPickerDialog
        open={open}
        onOpenChange={setOpen}
        onSelect={(url) => onChange([...value, url])}
      />
    </div>
  );
}

/**
 * Photo strip whose files upload straight to Cloudflare R2 through the CRM media
 * API. The bytes never reach Firestore or browser storage: the component keeps the
 * R2 URLs, and `onChange` hands them back for the record to store as media keys.
 */
export function PhotoUploadField({
  value,
  onChange,
  folder,
  usingApi,
  inputLabel,
  max = 8,
}: {
  value: string[];
  onChange: (urls: string[]) => void;
  /** Logical R2 folder accepted by the backend upload API (e.g. `reviews`). */
  folder: string;
  /** Uploads need the Dream Planet API with an admin sign-in. */
  usingApi: boolean;
  inputLabel: string;
  /** Most photos the record accepts; the backend keeps the same limit. */
  max?: number;
}) {
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const uploadFiles = async (files: File[], notice: string | null = null) => {
    setError(null);
    setUploading(true);
    setProgress(0);
    const uploaded: string[] = [];
    try {
      for (const file of files) {
        const record = await uploadMedia(file, {
          kind: "image",
          folder,
          onProgress: setProgress,
        });
        if (record.url) uploaded.push(record.url);
      }
      if (uploaded.length > 0) {
        // The media records resolve the R2 URLs back to media keys on save.
        await refreshMediaLibrary().catch(() => undefined);
        onChange([...value, ...uploaded]);
        setError(notice);
        toast.success(
          `${uploaded.length} photo${uploaded.length === 1 ? "" : "s"} uploaded to Cloudflare R2`,
          { description: "Stored in R2 and added to the media library." },
        );
      } else {
        setError("Cloudflare R2 has no public URL configured, so the photos can't be attached.");
      }
    } catch (uploadError) {
      // Keep the photos that already made it to R2 instead of starting over.
      if (uploaded.length > 0) {
        await refreshMediaLibrary().catch(() => undefined);
        onChange([...value, ...uploaded]);
      }
      setError(errorMessage(uploadError));
    } finally {
      setUploading(false);
      setProgress(null);
    }
  };

  return (
    <div className="space-y-3">
      {value.length > 0 ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {value.map((url, i) => (
            <div
              key={`${url}-${i}`}
              className="overflow-hidden rounded-lg border border-border bg-card"
            >
              <RemoteImage
                src={url}
                alt={`Photo ${i + 1}`}
                className="aspect-4/3 w-full bg-muted object-cover"
              />
              <div className="flex items-center justify-between px-1 py-0.5">
                <span className="pl-1.5 text-xs text-muted-foreground">{i + 1}</span>
                <RowTools
                  index={i}
                  count={value.length}
                  label={`photo ${i + 1}`}
                  onMove={(to) => onChange(move(value, i, to))}
                  onRemove={() => onChange(value.filter((_, j) => j !== i))}
                />
              </div>
            </div>
          ))}
        </div>
      ) : null}
      <Input
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp"
        disabled={uploading || !usingApi}
        aria-label={inputLabel}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (files.length === 0) return;
          const room = max - value.length;
          if (room <= 0) {
            setError(`At most ${max} photos can be attached.`);
            return;
          }
          const notice =
            files.length > room
              ? `Only the first ${room} photo${room === 1 ? "" : "s"} were added — ${max} is the limit.`
              : null;
          void uploadFiles(files.slice(0, room), notice);
        }}
      />
      {uploading ? (
        <p role="status" className="text-xs text-muted-foreground">
          Uploading photos to Cloudflare R2… {progress ?? 0}%
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          {usingApi
            ? `JPEG, PNG or WebP up to ${MAX_IMAGE_UPLOAD_BYTES / (1024 * 1024)} MB. Photos upload straight to Cloudflare R2; the review stores only the media key.`
            : "Photo uploads require the Dream Planet API with an admin sign-in. Nothing is saved in the browser."}
        </p>
      )}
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

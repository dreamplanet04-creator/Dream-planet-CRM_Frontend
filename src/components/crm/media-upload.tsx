import { useRef, useState } from "react";
import { FileText, Upload } from "lucide-react";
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
import { errorMessage } from "@/lib/crm/api-client";
import {
  formatFileSize,
  MAX_IMAGE_UPLOAD_BYTES,
  MAX_PDF_UPLOAD_BYTES,
  MEDIA_UPLOAD_FOLDERS,
  refreshMediaLibrary,
  uploadMedia,
  type MediaUploadKind,
} from "@/lib/crm/media";
import { Field } from "./ui";

const FOLDER_LABELS: Record<string, string> = {
  destinations: "Destinations",
  packages: "Packages",
  gallery: "Gallery",
  reviews: "Reviews",
  banners: "Banners",
  itineraries: "Itineraries",
};

/** Uploads an image or PDF straight to Cloudflare R2 through the CRM media API. */
export function MediaUploadDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [kind, setKind] = useState<MediaUploadKind>("image");
  const [folder, setFolder] = useState<string>(MEDIA_UPLOAD_FOLDERS.image[0]);
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const folders: readonly string[] = MEDIA_UPLOAD_FOLDERS[kind];

  const clearFile = () => {
    setFile(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  const reset = () => {
    setKind("image");
    setFolder(MEDIA_UPLOAD_FOLDERS.image[0]);
    clearFile();
    setProgress(null);
    setError(null);
  };

  const changeKind = (next: MediaUploadKind) => {
    setKind(next);
    setFolder(MEDIA_UPLOAD_FOLDERS[next][0]);
    clearFile();
    setError(null);
  };

  const submit = async () => {
    if (!file) {
      setError(
        kind === "image" ? "Choose an image file to upload." : "Choose a PDF file to upload.",
      );
      return;
    }
    setUploading(true);
    setError(null);
    setProgress(0);
    try {
      const record = await uploadMedia(file, { kind, folder, onProgress: setProgress });
      await refreshMediaLibrary().catch(() => undefined);
      toast.success(`${record.filename ?? record.key} uploaded to Cloudflare R2`, {
        description: record.url
          ? "Stored in R2 and added to the media library."
          : "Stored in R2; the public URL isn't configured.",
      });
      reset();
      onOpenChange(false);
    } catch (uploadError) {
      setError(errorMessage(uploadError));
    } finally {
      setUploading(false);
      setProgress(null);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (uploading) return;
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Upload to Cloudflare R2</DialogTitle>
          <DialogDescription>
            Files go straight to Cloudflare R2 through the Dream Planet API. Only the R2 object key
            and metadata are stored in Firestore — never the file bytes.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {error ? (
            <p
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive"
            >
              {error}
            </p>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="File type">
              <Select
                value={kind}
                onValueChange={(value) => changeKind(value === "pdf" ? "pdf" : "image")}
                disabled={uploading}
              >
                <SelectTrigger aria-label="File type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="image">Image</SelectItem>
                  <SelectItem value="pdf">PDF document</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Folder">
              <Select value={folder} onValueChange={setFolder} disabled={uploading}>
                <SelectTrigger aria-label="Upload folder">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {folders.map((name) => (
                    <SelectItem key={name} value={name}>
                      {FOLDER_LABELS[name] ?? name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <Field
            label={kind === "image" ? "Image file" : "PDF file"}
            hint={
              kind === "image"
                ? `JPEG, PNG or WebP up to ${MAX_IMAGE_UPLOAD_BYTES / (1024 * 1024)} MB.`
                : `PDF up to ${MAX_PDF_UPLOAD_BYTES / (1024 * 1024)} MB.`
            }
          >
            <Input
              ref={inputRef}
              type="file"
              accept={kind === "image" ? "image/jpeg,image/png,image/webp" : "application/pdf"}
              disabled={uploading}
              aria-label={kind === "image" ? "Image file" : "PDF file"}
              onChange={(event) => {
                setFile(event.target.files?.[0] ?? null);
                setError(null);
              }}
            />
          </Field>
          {file ? (
            <div className="flex items-center gap-2 rounded-lg border border-border bg-background/60 px-3 py-2 text-sm">
              {kind === "pdf" ? (
                <FileText className="size-4 shrink-0 text-muted-foreground" />
              ) : null}
              <span className="min-w-0 flex-1 truncate">{file.name}</span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {formatFileSize(file.size)}
              </span>
            </div>
          ) : null}
          {uploading ? (
            <div role="status" className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Uploading to Cloudflare R2…</span>
                <span>{progress ?? 0}%</span>
              </div>
              <div
                role="progressbar"
                aria-label="Upload progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progress ?? 0}
                className="h-2 overflow-hidden rounded-full bg-muted"
              >
                <div
                  className="h-full bg-primary transition-[width]"
                  style={{ width: `${progress ?? 0}%` }}
                />
              </div>
            </div>
          ) : null}
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              reset();
              onOpenChange(false);
            }}
            disabled={uploading}
          >
            Cancel
          </Button>
          <Button type="button" onClick={() => void submit()} disabled={uploading || !file}>
            <Upload className="size-4" />
            {uploading ? "Uploading…" : "Upload"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Cloudflare R2 media access.
 *
 * Every managed image in the CRM (destinations, packages, departure cities,
 * logos, login artwork and the Media Library) comes from Cloudflare R2. The
 * backend media API resolves each Firestore media record to its R2 public URL;
 * this module keeps one shared, in-memory cache of those records for the CRM.
 * Nothing here reads or writes browser storage, and image bytes never pass
 * through Firestore or the browser.
 */

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { API_BASE_URL, ApiError, apiGet, apiUpload, errorMessage } from "./api-client";
import { setMediaUrlOverrides, type ApiMediaRecord } from "./api-catalog";

const env = import.meta.env as Record<string, string | undefined>;
const configuredR2PublicBaseUrl = (env["VITE_R2_PUBLIC_BASE_URL"] ?? "").trim();

type MediaStatus = "idle" | "loading" | "ready" | "error";

export interface MediaLibraryState {
  status: MediaStatus;
  records: ApiMediaRecord[];
  error: unknown;
}

const idleState: MediaLibraryState = { status: "idle", records: [], error: null };
let state: MediaLibraryState = idleState;
let inflight: Promise<void> | null = null;
let generation = 0;
const listeners = new Set<() => void>();

function publish(next: MediaLibraryState): void {
  state = next;
  for (const listener of listeners) listener();
}

/**
 * Fills URLs omitted by older media API responses from their canonical R2 keys.
 * URLs already supplied by the backend always take precedence.
 */
export function resolveMediaRecordUrls(
  records: ApiMediaRecord[],
  publicBaseUrl = configuredR2PublicBaseUrl,
): ApiMediaRecord[] {
  const rawBaseUrl = publicBaseUrl.trim();
  if (!rawBaseUrl) return records;

  const parsedBaseUrl = new URL(rawBaseUrl);
  if (parsedBaseUrl.protocol !== "http:" && parsedBaseUrl.protocol !== "https:") {
    throw new Error("VITE_R2_PUBLIC_BASE_URL must use http or https.");
  }
  const baseUrl = rawBaseUrl.replace(/\/+$/, "");

  return records.map((record) => {
    if (typeof record.url === "string" && record.url.trim()) return record;

    const objectKey = record.objectKey.trim();
    const segments = objectKey.split("/");
    if (
      !/^[A-Za-z0-9._/-]+$/.test(objectKey) ||
      objectKey.startsWith("/") ||
      segments.some((segment) => !segment || segment === "." || segment === "..")
    ) {
      return record;
    }

    return { ...record, url: `${baseUrl}/${objectKey}` };
  });
}

/**
 * Fetches `/crm/media` and refreshes the media-key → R2 URL map used by catalog
 * records. Rejects when the API call fails so callers can show a clear error.
 */
export function loadMediaLibrary(): Promise<void> {
  if (inflight) return inflight;
  publish({ status: "loading", records: state.records, error: null });
  const current = generation;
  const pending = (async () => {
    try {
      const records = resolveMediaRecordUrls(await apiGet<ApiMediaRecord[]>("/crm/media"));
      if (current !== generation) return;
      setMediaUrlOverrides(records);
      publish({ status: "ready", records, error: null });
    } catch (error) {
      if (current !== generation) return;
      publish({ status: "error", records: [], error });
      throw error;
    } finally {
      if (current === generation) inflight = null;
    }
  })();
  inflight = pending;
  return pending;
}

/** Forces a fresh `/crm/media` request (e.g. right after an upload). */
export async function refreshMediaLibrary(): Promise<void> {
  if (inflight) {
    try {
      await inflight;
    } catch {
      // The failed request is replaced by the fresh one below.
    }
  }
  await loadMediaLibrary();
}

/** Drops every cached media record and R2 URL mapping (e.g. on sign-out). */
export function resetMediaLibrary(): void {
  generation += 1;
  inflight = null;
  setMediaUrlOverrides([]);
  publish(idleState);
}

function subscribeMedia(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export interface MediaLibrary {
  status: MediaStatus;
  /** Raw media records returned by the backend, with their R2 URLs. */
  records: ApiMediaRecord[];
  loading: boolean;
  /** Clear message when the media API request failed; `null` otherwise. */
  error: string | null;
  reload: () => void;
}

/** Shared R2 media records for CRM screens. Loads once on first use, then reuses the cache. */
export function useMediaLibrary(): MediaLibrary {
  const current = useSyncExternalStore(
    subscribeMedia,
    () => state,
    () => idleState,
  );
  const attempted = useRef(false);

  useEffect(() => {
    if (attempted.current) return;
    if (current.status === "idle" || (current.status === "error" && current.records.length === 0)) {
      attempted.current = true;
      void loadMediaLibrary().catch(() => undefined);
    }
  }, [current.status, current.records.length]);

  return {
    status: current.status,
    records: current.records,
    loading: current.status === "idle" || current.status === "loading",
    error: current.status === "error" ? errorMessage(current.error) : null,
    reload: () => {
      void loadMediaLibrary().catch(() => undefined);
    },
  };
}

// ---------------------------------------------------------------------------
// Uploads (images + PDFs) and media metadata helpers
// ---------------------------------------------------------------------------

/** Logical R2 folders accepted by the backend upload API, per file kind. */
export const MEDIA_UPLOAD_FOLDERS = {
  image: ["destinations", "packages", "gallery", "reviews", "banners"],
  pdf: ["itineraries"],
} as const;

export type MediaUploadKind = keyof typeof MEDIA_UPLOAD_FOLDERS;

export const MAX_IMAGE_UPLOAD_BYTES = 8 * 1024 * 1024;
export const MAX_PDF_UPLOAD_BYTES = 10 * 1024 * 1024;

const UPLOAD_MIME_EXTENSIONS: Record<MediaUploadKind, Record<string, readonly string[]>> = {
  image: {
    "image/jpeg": ["jpg", "jpeg"],
    "image/png": ["png"],
    "image/webp": ["webp"],
  },
  pdf: {
    "application/pdf": ["pdf"],
  },
};

function fileExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toLowerCase() : "";
}

/** Client-side pre-check mirroring the backend rules so obvious mistakes fail fast. */
export function validateMediaFile(file: File, kind: MediaUploadKind): void {
  const mimeType = (file.type || "").toLowerCase();
  const allowed = UPLOAD_MIME_EXTENSIONS[kind];
  const extensions = allowed[mimeType];
  if (!extensions) {
    throw new ApiError(
      null,
      "VALIDATION_ERROR",
      kind === "image"
        ? "Only JPEG, PNG and WebP images can be uploaded."
        : "Only PDF files can be uploaded.",
    );
  }
  const extension = fileExtension(file.name);
  if (!extension || !extensions.includes(extension)) {
    throw new ApiError(
      null,
      "VALIDATION_ERROR",
      `A ${mimeType} file must have the extension ${extensions.map((e) => `.${e}`).join(" or ")}.`,
    );
  }
  if (file.size === 0) {
    throw new ApiError(null, "VALIDATION_ERROR", "The selected file is empty.");
  }
  const limit = kind === "image" ? MAX_IMAGE_UPLOAD_BYTES : MAX_PDF_UPLOAD_BYTES;
  if (file.size > limit) {
    throw new ApiError(
      null,
      "VALIDATION_ERROR",
      `${kind === "image" ? "Images" : "PDFs"} must be ${limit / (1024 * 1024)} MB or smaller.`,
    );
  }
}

/**
 * Uploads an image or PDF straight to Cloudflare R2 through the backend media
 * API. The File is sent as raw bytes (no base64, no FileReader, no browser
 * storage) and the returned media record carries the metadata and R2 URL.
 */
export async function uploadMedia(
  file: File,
  options: {
    kind: MediaUploadKind;
    folder: string;
    onProgress?: (percent: number) => void;
    signal?: AbortSignal;
  },
): Promise<ApiMediaRecord> {
  const folders: readonly string[] = MEDIA_UPLOAD_FOLDERS[options.kind];
  if (!folders.includes(options.folder)) {
    throw new ApiError(null, "VALIDATION_ERROR", `Folder must be one of: ${folders.join(", ")}.`);
  }
  validateMediaFile(file, options.kind);
  return apiUpload<ApiMediaRecord>("/crm/media/uploads", file, {
    query: { kind: options.kind, folder: options.folder, filename: file.name },
    ...(options.onProgress ? { onProgress: options.onProgress } : {}),
    ...(options.signal ? { signal: options.signal } : {}),
  });
}

/** True when a media record holds a PDF document rather than an image. */
export function isPdfMediaRecord(record: ApiMediaRecord): boolean {
  if (record.kind === "pdf" || record.contentType === "application/pdf") return true;
  const objectKey = record.objectKey.toLowerCase();
  return objectKey.startsWith("media/pdfs/") || objectKey.endsWith(".pdf");
}

/** File name shown in the library; falls back to the media key for migrated records. */
export function mediaDisplayName(record: ApiMediaRecord): string {
  return record.filename?.trim() || record.key;
}

export function formatFileSize(bytes: number | undefined): string {
  if (bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Reads a published media record's R2 URL from the public media API (no auth needed). */
export async function fetchPublicMediaUrl(
  key: string,
  signal?: AbortSignal,
): Promise<string | null> {
  try {
    const init: RequestInit = { headers: { Accept: "application/json" } };
    if (signal) init.signal = signal;
    const response = await fetch(`${API_BASE_URL}/media/${encodeURIComponent(key)}`, init);
    if (!response.ok) return null;
    const payload: unknown = await response.json();
    if (typeof payload !== "object" || payload === null) return null;
    const envelope = payload as { success?: unknown; data?: unknown };
    if (envelope.success !== true || typeof envelope.data !== "object" || envelope.data === null) {
      return null;
    }
    const url = (envelope.data as { url?: unknown }).url;
    return typeof url === "string" && url.length > 0 ? url : null;
  } catch {
    return null;
  }
}

/**
 * Resolves a published media key to its R2 URL for pre-auth screens such as the
 * login page. Returns `null` while loading or when the media API has no R2 URL.
 */
export function usePublicMediaUrl(key: string): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    setUrl(null);
    void fetchPublicMediaUrl(key, controller.signal).then((next) => {
      if (!controller.signal.aborted) setUrl(next);
    });
    return () => controller.abort();
  }, [key]);
  return url;
}

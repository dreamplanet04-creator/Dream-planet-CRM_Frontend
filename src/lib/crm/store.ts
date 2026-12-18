import { useSyncExternalStore } from "react";
import { toast } from "sonner";

import { attachDemoR2Images, createSeed, stripImageFields } from "./seed";
import type { Db } from "./types";

// Demo persistence: the whole dataset lives under one browser-storage key. A real backend
// replaces `readDb`/`saveDb` only; pages talk to the store, never to storage directly.
//
// Browser storage holds non-image demo state only. Image fields are stripped before every
// write and from legacy saves when they are read, then re-attached from the verified
// Cloudflare R2 catalogue in `seed.ts`. No image URL, base64 image data, blob or local
// file path is persisted here, and stored image values are never rendered.
const KEY = "dream-planet-crm:v1";
const COLLECTIONS = [
  "destinations",
  "packages",
  "cities",
  "enquiries",
  "reviews",
  "forms",
  "sales",
  "payments",
  "confirmedClients",
] as const;

let cache: Db | null = null;
let corrupted = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function looksLikeDb(value: unknown): value is Db {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  if (record["version"] !== 1) return false;
  if (typeof record["settings"] !== "object" || record["settings"] === null) return false;
  return COLLECTIONS.every((key) => Array.isArray(record[key]));
}

function freshDb(): Db {
  return attachDemoR2Images(createSeed());
}

export function readDb(): Db {
  if (cache) return cache;
  if (typeof localStorage === "undefined") return (cache = freshDb());
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return (cache = freshDb());
    const parsed: unknown = JSON.parse(raw);
    if (!looksLikeDb(parsed)) throw new Error("Unrecognised data");
    const clean = stripImageFields(parsed);
    // Saves written before the R2-only cleanup can still hold image URLs or data:
    // rewrite them without any image fields so browser storage stops carrying images.
    const cleanRaw = JSON.stringify(clean);
    if (cleanRaw !== raw) {
      try {
        localStorage.setItem(KEY, cleanRaw);
      } catch {
        // Storage is read-only: keep serving the sanitized copy from memory.
      }
    }
    corrupted = false;
    return (cache = attachDemoR2Images(clean));
  } catch {
    corrupted = true;
    return (cache = freshDb());
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      cache = null;
      emit();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useDb(): Db {
  return useSyncExternalStore(subscribe, readDb, readDb);
}

/** True when the saved demo data could not be read and the starting content is shown instead. */
export function useStorageCorrupted() {
  return useSyncExternalStore(
    subscribe,
    () => {
      readDb();
      return corrupted;
    },
    () => false,
  );
}

/** Applies a change and writes it to browser storage. Returns false when the write failed. */
export function saveDb(change: (db: Db) => Db, message?: string): boolean {
  const next = change(readDb());
  try {
    // Only non-image demo state is persisted; the in-memory copy keeps its R2 URLs.
    localStorage.setItem(KEY, JSON.stringify(stripImageFields(next)));
  } catch {
    toast.error("Couldn't save this change", {
      description: "Browser storage is full or unavailable. Nothing was changed.",
    });
    return false;
  }
  cache = next;
  corrupted = false;
  emit();
  if (message) toast.success(message, { description: "Demo · saved in this browser only" });
  return true;
}

export function resetDb() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Storage unavailable: fall through to the in-memory starting content.
  }
  cache = freshDb();
  corrupted = false;
  emit();
}

import { useSyncExternalStore } from "react";
import { toast } from "sonner";

import { createSeed } from "./seed";
import type { Db } from "./types";

// Demo persistence: the whole dataset lives under one browser-storage key. A real backend
// replaces `readDb`/`saveDb` only; pages talk to the store, never to storage directly.
const KEY = "dream-planet-crm:v1";

let cache: Db | null = null;
let corrupted = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function readDb(): Db {
  if (cache) return cache;
  if (typeof localStorage === "undefined") return (cache = createSeed());
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return (cache = createSeed());
    const parsed = JSON.parse(raw) as Db | null;
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.packages)) {
      throw new Error("Unrecognised data");
    }
    corrupted = false;
    return (cache = parsed);
  } catch {
    corrupted = true;
    return (cache = createSeed());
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
    localStorage.setItem(KEY, JSON.stringify(next));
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
  cache = createSeed();
  corrupted = false;
  emit();
}

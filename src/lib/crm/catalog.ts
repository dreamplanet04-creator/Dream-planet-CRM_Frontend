import { useEffect, useRef, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { isFirebaseAuthEnabled, onSessionEnded } from "./auth";
import {
  cityPayload,
  cityUpdatePayload,
  destinationPayload,
  destinationUpdatePayload,
  enquiryPayload,
  formSettingPayload,
  formSettingUpdatePayload,
  packagePayload,
  packageUpdatePayload,
  toCity,
  toDestination,
  toEnquiry,
  toFormSetting,
  toPackage,
  type ApiDepartureCity,
  type ApiDestination,
  type ApiEnquiry,
  type ApiFormSetting,
  type ApiPackage,
} from "./api-catalog";
import { apiDelete, apiGet, apiPatch, apiPost, errorMessage } from "./api-client";
import { nowIso, uid } from "./format";
import { loadMediaLibrary, resetMediaLibrary } from "./media";
import { removeCity } from "./rules";
import { saveDb, useDb } from "./store";
import type {
  City,
  Destination,
  Enquiry,
  EnquiryStatus,
  FormSetting,
  TravelPackage,
} from "./types";

/**
 * Catalog data hooks for Destinations, Packages, Departure Cities and Enquiries.
 *
 * With Firebase configured, reads go through the Dream Planet API and
 * mutations are POST/PATCH/DELETE calls. API failures are surfaced as errors
 * (never hidden behind the local demo data). Without Firebase config the CRM
 * keeps its original local demo store so the frontend runs standalone.
 */

const STORAGE_ERROR = "Browser storage is full or unavailable. Nothing was changed.";

type ResourceStatus = "idle" | "loading" | "ready" | "error";

interface ResourceState<T> {
  status: ResourceStatus;
  items: T[];
  error: unknown;
}

interface CatalogResource<T> {
  load: () => Promise<void>;
  refresh: () => Promise<void>;
  reset: () => void;
  useValue: () => ResourceState<T>;
}

function createResource<TApi, TModel>(
  path: string,
  map: (api: TApi) => TModel,
  options: { needsMedia?: boolean } = {},
): CatalogResource<TModel> {
  let state: ResourceState<TModel> = { status: "idle", items: [], error: null };
  let inflight: Promise<void> | null = null;
  let generation = 0;
  const listeners = new Set<() => void>();
  const serverState: ResourceState<TModel> = { status: "idle", items: [], error: null };

  function publish(next: ResourceState<TModel>): void {
    state = next;
    for (const listener of listeners) listener();
  }

  async function load(): Promise<void> {
    if (inflight) return inflight;
    publish({ status: "loading", items: state.items, error: null });
    const current = generation;
    const pending = (async () => {
      try {
        // Media keys are resolved through the backend R2 media library first.
        // Records without images (enquiries) skip the media request entirely.
        if (options.needsMedia ?? true) await loadMediaLibrary();
        const rows = await apiGet<TApi[]>(path);
        if (current !== generation) return;
        publish({ status: "ready", items: rows.map(map), error: null });
      } catch (error) {
        if (current !== generation) return;
        publish({ status: "error", items: [], error });
      } finally {
        if (current === generation) inflight = null;
      }
    })();
    inflight = pending;
    return pending;
  }

  async function refresh(): Promise<void> {
    if (inflight) await inflight;
    await load();
  }

  /** Drops cached API data so a new session never sees the previous session's records. */
  function reset(): void {
    generation += 1;
    inflight = null;
    publish({ status: "idle", items: [], error: null });
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function useValue(): ResourceState<TModel> {
    return useSyncExternalStore(
      subscribe,
      () => state,
      () => serverState,
    );
  }

  return { load, refresh, reset, useValue };
}

const destinationsResource = createResource<ApiDestination, Destination>(
  "/crm/destinations",
  toDestination,
);
const packagesResource = createResource<ApiPackage, TravelPackage>("/crm/packages", toPackage);
const citiesResource = createResource<ApiDepartureCity, City>("/crm/departure-cities", toCity);
const enquiriesResource = createResource<ApiEnquiry, Enquiry>("/crm/enquiries", toEnquiry, {
  needsMedia: false,
});
const formSettingsResource = createResource<ApiFormSetting, FormSetting>(
  "/crm/form-settings",
  toFormSetting,
  { needsMedia: false },
);

// Signing out (or an expired session) must not leave another admin's catalog data in memory.
onSessionEnded(() => {
  destinationsResource.reset();
  packagesResource.reset();
  citiesResource.reset();
  enquiriesResource.reset();
  formSettingsResource.reset();
  resetMediaLibrary();
});

function useCatalogResource<T>(resource: CatalogResource<T>, apiMode: boolean): ResourceState<T> {
  const state = resource.useValue();
  const attempted = useRef(false);
  useEffect(() => {
    if (!apiMode || attempted.current) return;
    if (state.status === "idle" || state.status === "error") {
      attempted.current = true;
      void resource.load();
    }
  }, [apiMode, state.status, resource]);
  return state;
}

export interface CollectionCatalog<T> {
  items: T[];
  loading: boolean;
  /** True when reads and writes go to the API; false for the local demo store. */
  usingApi: boolean;
  /**
   * Set when an API-mode request failed. The CRM never substitutes demo data
   * while the API is configured; screens show this error with a retry action.
   */
  error: string | null;
  reload: () => void;
}

export function useDestinationsCatalog(): CollectionCatalog<Destination> & {
  create: (record: Destination) => Promise<void>;
  update: (previousSlug: string, record: Destination) => Promise<void>;
  setPublished: (slug: string, published: boolean) => Promise<void>;
  remove: (slug: string) => Promise<void>;
} {
  const db = useDb();
  const apiMode = isFirebaseAuthEnabled();
  const state = useCatalogResource(destinationsResource, apiMode);
  // API mode never falls back to browser demo data, even after a failed request.
  const usingApi = apiMode;
  const loading = apiMode && (state.status === "idle" || state.status === "loading");

  async function create(record: Destination): Promise<void> {
    if (!usingApi) {
      const saved: Destination = { ...record, id: uid("dest"), updatedAt: nowIso() };
      if (
        !saveDb((s) => ({ ...s, destinations: [...s.destinations, saved] }), `${saved.name} added`)
      ) {
        throw new Error(STORAGE_ERROR);
      }
      return;
    }
    await apiPost<ApiDestination>("/crm/destinations", destinationPayload(record));
    toast.success(`${record.name} added`, { description: "Saved to the Dream Planet API" });
    await destinationsResource.refresh();
  }

  async function update(previousSlug: string, record: Destination): Promise<void> {
    if (!usingApi) {
      const saved: Destination = { ...record, updatedAt: nowIso() };
      if (
        !saveDb(
          (s) => ({
            ...s,
            destinations: s.destinations.map((d) =>
              d.id === saved.id || d.slug === previousSlug ? saved : d,
            ),
          }),
          "Destination updated",
        )
      ) {
        throw new Error(STORAGE_ERROR);
      }
      return;
    }
    await apiPatch<ApiDestination>(
      `/crm/destinations/${encodeURIComponent(previousSlug)}`,
      destinationUpdatePayload(record),
    );
    toast.success("Destination updated", { description: "Saved to the Dream Planet API" });
    await destinationsResource.refresh();
  }

  async function setPublished(slug: string, published: boolean): Promise<void> {
    if (!usingApi) {
      const status = published ? "published" : "draft";
      saveDb(
        (s) => ({
          ...s,
          destinations: s.destinations.map((d) =>
            d.id === slug || d.slug === slug ? { ...d, status, updatedAt: nowIso() } : d,
          ),
        }),
        published ? "Destination published" : "Destination moved to draft",
      );
      return;
    }
    await apiPatch<ApiDestination>(`/crm/destinations/${encodeURIComponent(slug)}`, { published });
    toast.success(published ? "Destination published" : "Destination moved to draft");
    await destinationsResource.refresh();
  }

  async function remove(slug: string): Promise<void> {
    if (!usingApi) {
      if (
        !saveDb(
          (s) => ({
            ...s,
            destinations: s.destinations.filter((d) => d.id !== slug && d.slug !== slug),
          }),
          "Destination deleted",
        )
      ) {
        throw new Error(STORAGE_ERROR);
      }
      return;
    }
    await apiDelete<ApiDestination>(`/crm/destinations/${encodeURIComponent(slug)}`);
    toast.success("Destination deleted");
    await destinationsResource.refresh();
  }

  return {
    items: usingApi ? state.items : db.destinations,
    loading,
    usingApi,
    error: apiMode && state.status === "error" ? errorMessage(state.error) : null,
    reload: () => void destinationsResource.refresh(),
    create,
    update,
    setPublished,
    remove,
  };
}

export function usePackagesCatalog(): CollectionCatalog<TravelPackage> & {
  create: (record: TravelPackage) => Promise<void>;
  update: (record: TravelPackage) => Promise<void>;
  remove: (id: string) => Promise<void>;
} {
  const db = useDb();
  const apiMode = isFirebaseAuthEnabled();
  const state = useCatalogResource(packagesResource, apiMode);
  // API mode never falls back to browser demo data, even after a failed request.
  const usingApi = apiMode;
  const loading = apiMode && (state.status === "idle" || state.status === "loading");

  async function create(record: TravelPackage): Promise<void> {
    if (!usingApi) {
      const saved: TravelPackage = { ...record, id: uid("package"), updatedAt: nowIso() };
      if (!saveDb((s) => ({ ...s, packages: [...s.packages, saved] }), "Package added")) {
        throw new Error(STORAGE_ERROR);
      }
      return;
    }
    await apiPost<ApiPackage>("/crm/packages", packagePayload(record));
    toast.success(`${record.title} added`, { description: "Saved to the Dream Planet API" });
    await packagesResource.refresh();
  }

  async function update(record: TravelPackage): Promise<void> {
    if (!usingApi) {
      const saved: TravelPackage = { ...record, updatedAt: nowIso() };
      if (
        !saveDb(
          (s) => ({
            ...s,
            packages: s.packages.map((p) =>
              p.id === saved.id || p.slug === saved.slug ? saved : p,
            ),
          }),
          "Package updated",
        )
      ) {
        throw new Error(STORAGE_ERROR);
      }
      return;
    }
    await apiPatch<ApiPackage>(
      `/crm/packages/${encodeURIComponent(record.id)}`,
      packageUpdatePayload(record),
    );
    toast.success("Package updated", { description: "Saved to the Dream Planet API" });
    await packagesResource.refresh();
  }

  async function remove(id: string): Promise<void> {
    if (!usingApi) {
      if (
        !saveDb(
          (s) => ({ ...s, packages: s.packages.filter((p) => p.id !== id && p.slug !== id) }),
          "Package deleted",
        )
      ) {
        throw new Error(STORAGE_ERROR);
      }
      return;
    }
    await apiDelete<ApiPackage>(`/crm/packages/${encodeURIComponent(id)}`);
    toast.success("Package deleted");
    await packagesResource.refresh();
  }

  return {
    items: usingApi ? state.items : db.packages,
    loading,
    usingApi,
    error: apiMode && state.status === "error" ? errorMessage(state.error) : null,
    reload: () => void packagesResource.refresh(),
    create,
    update,
    remove,
  };
}

export function useCitiesCatalog(): CollectionCatalog<City> & {
  create: (record: City) => Promise<void>;
  update: (record: City) => Promise<void>;
  setActive: (id: string, active: boolean) => Promise<void>;
  remove: (id: string) => Promise<void>;
} {
  const db = useDb();
  const apiMode = isFirebaseAuthEnabled();
  const state = useCatalogResource(citiesResource, apiMode);
  // API mode never falls back to browser demo data, even after a failed request.
  const usingApi = apiMode;
  const loading = apiMode && (state.status === "idle" || state.status === "loading");

  async function create(record: City): Promise<void> {
    if (!usingApi) {
      const saved: City = { ...record, id: uid("city"), updatedAt: nowIso() };
      if (!saveDb((s) => ({ ...s, cities: [...s.cities, saved] }), `${saved.name} added`)) {
        throw new Error(STORAGE_ERROR);
      }
      return;
    }
    await apiPost<ApiDepartureCity>("/crm/departure-cities", cityPayload(record));
    toast.success(`${record.name} added`, { description: "Saved to the Dream Planet API" });
    await citiesResource.refresh();
  }

  async function update(record: City): Promise<void> {
    if (!usingApi) {
      const saved: City = { ...record, updatedAt: nowIso() };
      if (
        !saveDb(
          (s) => ({
            ...s,
            cities: s.cities.map((c) => (c.id === saved.id || c.slug === saved.slug ? saved : c)),
          }),
          "City updated",
        )
      ) {
        throw new Error(STORAGE_ERROR);
      }
      return;
    }
    await apiPatch<ApiDepartureCity>(
      `/crm/departure-cities/${encodeURIComponent(record.id)}`,
      cityUpdatePayload(record),
    );
    toast.success("Departure city updated", { description: "Saved to the Dream Planet API" });
    await citiesResource.refresh();
  }

  async function setActive(id: string, active: boolean): Promise<void> {
    if (!usingApi) {
      saveDb(
        (s) => ({
          ...s,
          cities: s.cities.map((c) =>
            c.id === id || c.slug === id ? { ...c, active, updatedAt: nowIso() } : c,
          ),
        }),
        active ? "City activated" : "City deactivated",
      );
      return;
    }
    await apiPatch<ApiDepartureCity>(`/crm/departure-cities/${encodeURIComponent(id)}`, {
      published: active,
    });
    toast.success(active ? "City activated" : "City deactivated");
    await citiesResource.refresh();
  }

  async function remove(id: string): Promise<void> {
    if (!usingApi) {
      const city = db.cities.find((c) => c.id === id || c.slug === id);
      if (!saveDb((s) => removeCity(s, city?.id ?? id), `${city?.name ?? "City"} deleted`)) {
        throw new Error(STORAGE_ERROR);
      }
      return;
    }
    await apiDelete<ApiDepartureCity>(`/crm/departure-cities/${encodeURIComponent(id)}`);
    toast.success("Departure city deleted");
    await citiesResource.refresh();
  }

  return {
    items: usingApi ? state.items : db.cities,
    loading,
    usingApi,
    error: apiMode && state.status === "error" ? errorMessage(state.error) : null,
    reload: () => void citiesResource.refresh(),
    create,
    update,
    setActive,
    remove,
  };
}

export function useEnquiriesCatalog(): CollectionCatalog<Enquiry> & {
  create: (record: Enquiry) => Promise<void>;
  update: (record: Enquiry) => Promise<void>;
  setStatus: (id: string, status: EnquiryStatus) => Promise<void>;
  remove: (id: string) => Promise<void>;
} {
  const db = useDb();
  const apiMode = isFirebaseAuthEnabled();
  const state = useCatalogResource(enquiriesResource, apiMode);
  // API mode never falls back to browser demo data, even after a failed request.
  const usingApi = apiMode;
  const loading = apiMode && (state.status === "idle" || state.status === "loading");

  async function create(record: Enquiry): Promise<void> {
    if (!usingApi) {
      const saved: Enquiry = {
        ...record,
        id: record.id || uid("enq"),
        submittedAt: record.submittedAt || nowIso(),
      };
      if (!saveDb((s) => ({ ...s, enquiries: [...s.enquiries, saved] }), "Enquiry added")) {
        throw new Error(STORAGE_ERROR);
      }
      return;
    }
    await apiPost<ApiEnquiry>("/crm/enquiries", enquiryPayload(record));
    toast.success(`${record.name.trim()} added`, { description: "Saved to the Dream Planet API" });
    await enquiriesResource.refresh();
  }

  async function update(record: Enquiry): Promise<void> {
    if (!usingApi) {
      const saved: Enquiry = { ...record, submittedAt: record.submittedAt || nowIso() };
      if (
        !saveDb(
          (s) => ({
            ...s,
            enquiries: s.enquiries.map((e) => (e.id === saved.id ? saved : e)),
          }),
          "Enquiry updated",
        )
      ) {
        throw new Error(STORAGE_ERROR);
      }
      return;
    }
    await apiPatch<ApiEnquiry>(
      `/crm/enquiries/${encodeURIComponent(record.id)}`,
      enquiryPayload(record),
    );
    toast.success("Enquiry updated", { description: "Saved to the Dream Planet API" });
    await enquiriesResource.refresh();
  }

  async function setStatus(id: string, status: EnquiryStatus): Promise<void> {
    if (!usingApi) {
      if (
        !saveDb(
          (s) => ({
            ...s,
            enquiries: s.enquiries.map((e) => (e.id === id ? { ...e, status } : e)),
          }),
          "Enquiry status updated",
        )
      ) {
        throw new Error(STORAGE_ERROR);
      }
      return;
    }
    await apiPatch<ApiEnquiry>(`/crm/enquiries/${encodeURIComponent(id)}`, { status });
    toast.success(`Enquiry marked as ${status}`, { description: "Saved to the Dream Planet API" });
    await enquiriesResource.refresh();
  }

  async function remove(id: string): Promise<void> {
    if (!usingApi) {
      if (
        !saveDb(
          (s) => ({ ...s, enquiries: s.enquiries.filter((e) => e.id !== id) }),
          "Enquiry deleted",
        )
      ) {
        throw new Error(STORAGE_ERROR);
      }
      return;
    }
    await apiDelete<ApiEnquiry>(`/crm/enquiries/${encodeURIComponent(id)}`);
    toast.success("Enquiry deleted");
    await enquiriesResource.refresh();
  }

  return {
    items: usingApi ? state.items : db.enquiries,
    loading,
    usingApi,
    error: apiMode && state.status === "error" ? errorMessage(state.error) : null,
    reload: () => void enquiriesResource.refresh(),
    create,
    update,
    setStatus,
    remove,
  };
}

export function useFormSettingsCatalog(): CollectionCatalog<FormSetting> & {
  create: (record: FormSetting) => Promise<void>;
  update: (record: FormSetting) => Promise<void>;
  restoreDefaults: (defaults: FormSetting[]) => Promise<void>;
} {
  const db = useDb();
  const apiMode = isFirebaseAuthEnabled();
  const state = useCatalogResource(formSettingsResource, apiMode);
  // API mode never falls back to browser demo data, even after a failed request.
  const usingApi = apiMode;
  const loading = apiMode && (state.status === "idle" || state.status === "loading");

  async function create(record: FormSetting): Promise<void> {
    if (!usingApi) {
      if (
        !saveDb(
          (s) => ({ ...s, forms: [...s.forms.filter((f) => f.id !== record.id), record] }),
          `${record.name} added`,
        )
      ) {
        throw new Error(STORAGE_ERROR);
      }
      return;
    }
    await apiPost<ApiFormSetting>("/crm/form-settings", formSettingPayload(record));
    toast.success(`${record.name.trim()} added`, {
      description: "Saved to the Dream Planet API",
    });
    await formSettingsResource.refresh();
  }

  async function update(record: FormSetting): Promise<void> {
    if (!usingApi) {
      if (
        !saveDb(
          (s) => ({
            ...s,
            forms: s.forms.map((form) => (form.id === record.id ? record : form)),
          }),
          "Form settings saved",
        )
      ) {
        throw new Error(STORAGE_ERROR);
      }
      return;
    }
    await apiPatch<ApiFormSetting>(
      `/crm/form-settings/${encodeURIComponent(record.id)}`,
      formSettingUpdatePayload(record),
    );
    toast.success("Form settings saved", { description: "Saved to the Dream Planet API" });
    await formSettingsResource.refresh();
  }

  /**
   * Demo mode restores every seed form (keeping forms that aren't seeds). API mode
   * only creates the seed forms whose IDs are missing, so stored configurations
   * are never overwritten.
   */
  async function restoreDefaults(defaults: FormSetting[]): Promise<void> {
    if (!usingApi) {
      const merged = [
        ...db.forms.map((form) => defaults.find((entry) => entry.id === form.id) ?? form),
        ...defaults.filter((entry) => !db.forms.some((form) => form.id === entry.id)),
      ];
      if (!saveDb((s) => ({ ...s, forms: merged }), "Form defaults restored")) {
        throw new Error(STORAGE_ERROR);
      }
      return;
    }
    const existing = new Set(state.items.map((form) => form.id));
    const missing = defaults.filter((form) => !existing.has(form.id));
    if (missing.length === 0) {
      toast.info("All default forms already exist");
      return;
    }
    for (const form of missing) {
      await apiPost<ApiFormSetting>("/crm/form-settings", formSettingPayload(form));
    }
    toast.success(
      missing.length === 1 ? "1 default form created" : `${missing.length} default forms created`,
      { description: "Saved to the Dream Planet API" },
    );
    await formSettingsResource.refresh();
  }

  return {
    items: usingApi ? state.items : db.forms,
    loading,
    usingApi,
    error: apiMode && state.status === "error" ? errorMessage(state.error) : null,
    reload: () => void formSettingsResource.refresh(),
    create,
    update,
    restoreDefaults,
  };
}

import { useEffect, useRef, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { isFirebaseAuthEnabled, onSessionEnded } from "./auth";
import {
  cityPayload,
  cityUpdatePayload,
  confirmedClientPayload,
  confirmedClientUpdatePayload,
  derivePaymentRows,
  destinationPayload,
  destinationUpdatePayload,
  enquiryPayload,
  formSettingPayload,
  formSettingUpdatePayload,
  packagePayload,
  packageUpdatePayload,
  paymentPayload,
  paymentUpdatePayload,
  reviewPayload,
  reviewUpdatePayload,
  salePayload,
  saleUpdatePayload,
  settingsPayload,
  toCity,
  toConfirmedClient,
  toDestination,
  toEnquiry,
  toFormSetting,
  toPackage,
  toPayment,
  toReview,
  toSale,
  toSettings,
  withConfirmedClientLabels,
  withSaleLabels,
  type ApiConfirmedClient,
  type ApiDepartureCity,
  type ApiDestination,
  type ApiEnquiry,
  type ApiFormSetting,
  type ApiPackage,
  type ApiPayment,
  type ApiReview,
  type ApiSale,
  type ApiSettings,
  type PaymentPayload,
} from "./api-catalog";
import { apiDelete, apiGet, apiPatch, apiPost, errorMessage } from "./api-client";
import { nowIso, uid } from "./format";
import { loadMediaLibrary, resetMediaLibrary } from "./media";
import { removeCity } from "./rules";
import { attachDemoR2Images, createSeed } from "./seed";
import { saveDb, useDb } from "./store";
import type {
  City,
  ConfirmedClient,
  Destination,
  Enquiry,
  EnquiryStatus,
  FormSetting,
  PaymentReceipt,
  PaymentRecord,
  PaymentStatus,
  Review,
  ReviewStatus,
  SaleRecord,
  Settings,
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
// Review photos are media keys, so the media library is needed to resolve them.
const reviewsResource = createResource<ApiReview, Review>("/crm/reviews", toReview);
// Sales carry no media: amounts, dates and a package slug only.
const salesResource = createResource<ApiSale, SaleRecord>("/crm/sales", toSale, {
  needsMedia: false,
});
// Payments are receipts: amounts, dates and a sale reference only, no media.
const paymentsResource = createResource<ApiPayment, PaymentReceipt>("/crm/payments", toPayment, {
  needsMedia: false,
});
// Confirmed clients carry a package slug, not images, so the media library isn't needed.
const confirmedClientsResource = createResource<ApiConfirmedClient, ConfirmedClient>(
  "/crm/confirmed-clients",
  toConfirmedClient,
  { needsMedia: false },
);

// General settings are a single document (`settings/general`), not a list, so they
// use their own small resource instead of the list-based catalog resource above.
interface SettingsState {
  status: ResourceStatus;
  settings: Settings | null;
  error: unknown;
}

interface SettingsResource {
  load: () => Promise<void>;
  refresh: () => Promise<void>;
  reset: () => void;
  useValue: () => SettingsState;
}

function createSettingsResource(path: string): SettingsResource {
  let state: SettingsState = { status: "idle", settings: null, error: null };
  let inflight: Promise<void> | null = null;
  let generation = 0;
  const listeners = new Set<() => void>();
  const serverState: SettingsState = { status: "idle", settings: null, error: null };

  function publish(next: SettingsState): void {
    state = next;
    for (const listener of listeners) listener();
  }

  async function load(): Promise<void> {
    if (inflight) return inflight;
    publish({ status: "loading", settings: state.settings, error: null });
    const current = generation;
    const pending = (async () => {
      try {
        // The SEO image is a media key that the UI renders as its R2 URL.
        await loadMediaLibrary();
        const record = await apiGet<ApiSettings>(path);
        if (current !== generation) return;
        publish({ status: "ready", settings: toSettings(record), error: null });
      } catch (error) {
        if (current !== generation) return;
        publish({ status: "error", settings: null, error });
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

  /** Drops cached settings so a new session never sees the previous admin's data. */
  function reset(): void {
    generation += 1;
    inflight = null;
    publish({ status: "idle", settings: null, error: null });
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function useValue(): SettingsState {
    return useSyncExternalStore(
      subscribe,
      () => state,
      () => serverState,
    );
  }

  return { load, refresh, reset, useValue };
}

const settingsResource = createSettingsResource("/crm/settings");

// Signing out (or an expired session) must not leave another admin's catalog data in memory.
onSessionEnded(() => {
  destinationsResource.reset();
  packagesResource.reset();
  citiesResource.reset();
  enquiriesResource.reset();
  formSettingsResource.reset();
  reviewsResource.reset();
  salesResource.reset();
  paymentsResource.reset();
  confirmedClientsResource.reset();
  settingsResource.reset();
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

export function useReviewsCatalog(): CollectionCatalog<Review> & {
  create: (record: Review) => Promise<void>;
  update: (record: Review, options?: { includeImages?: boolean }) => Promise<void>;
  setStatus: (id: string, status: ReviewStatus) => Promise<void>;
  setFeatured: (id: string, featured: boolean) => Promise<void>;
  remove: (id: string) => Promise<void>;
} {
  const db = useDb();
  const apiMode = isFirebaseAuthEnabled();
  const state = useCatalogResource(reviewsResource, apiMode);
  // API mode never falls back to browser demo data, even after a failed request.
  const usingApi = apiMode;
  const loading = apiMode && (state.status === "idle" || state.status === "loading");

  const moderationMessage: Record<ReviewStatus, string> = {
    pending: "Review moved to pending",
    published: "Review published",
    rejected: "Review rejected",
  };

  async function create(record: Review): Promise<void> {
    if (!usingApi) {
      const saved: Review = {
        ...record,
        id: record.id || uid("review"),
        createdAt: record.createdAt || nowIso(),
      };
      if (!saveDb((s) => ({ ...s, reviews: [saved, ...s.reviews] }), "Review added")) {
        throw new Error(STORAGE_ERROR);
      }
      return;
    }
    await apiPost<ApiReview>("/crm/reviews", reviewPayload(record));
    toast.success(`${record.name.trim()} added`, { description: "Saved to the Dream Planet API" });
    await reviewsResource.refresh();
  }

  async function update(record: Review, options?: { includeImages?: boolean }): Promise<void> {
    if (!usingApi) {
      const saved: Review = { ...record, createdAt: record.createdAt || nowIso() };
      if (
        !saveDb(
          (s) => ({ ...s, reviews: s.reviews.map((r) => (r.id === saved.id ? saved : r)) }),
          "Review updated",
        )
      ) {
        throw new Error(STORAGE_ERROR);
      }
      return;
    }
    await apiPatch<ApiReview>(
      `/crm/reviews/${encodeURIComponent(record.id)}`,
      reviewUpdatePayload(record, options),
    );
    toast.success("Review updated", { description: "Saved to the Dream Planet API" });
    await reviewsResource.refresh();
  }

  async function setStatus(id: string, status: ReviewStatus): Promise<void> {
    if (!usingApi) {
      if (
        !saveDb(
          (s) => ({
            ...s,
            reviews: s.reviews.map((r) => (r.id === id ? { ...r, status } : r)),
          }),
          moderationMessage[status],
        )
      ) {
        throw new Error(STORAGE_ERROR);
      }
      return;
    }
    await apiPatch<ApiReview>(`/crm/reviews/${encodeURIComponent(id)}`, { status });
    toast.success(moderationMessage[status], { description: "Saved to the Dream Planet API" });
    await reviewsResource.refresh();
  }

  async function setFeatured(id: string, featured: boolean): Promise<void> {
    const message = featured ? "Review featured" : "Review unfeatured";
    if (!usingApi) {
      if (
        !saveDb(
          (s) => ({
            ...s,
            reviews: s.reviews.map((r) => (r.id === id ? { ...r, featured } : r)),
          }),
          message,
        )
      ) {
        throw new Error(STORAGE_ERROR);
      }
      return;
    }
    await apiPatch<ApiReview>(`/crm/reviews/${encodeURIComponent(id)}`, { featured });
    toast.success(message, { description: "Saved to the Dream Planet API" });
    await reviewsResource.refresh();
  }

  async function remove(id: string): Promise<void> {
    if (!usingApi) {
      if (
        !saveDb((s) => ({ ...s, reviews: s.reviews.filter((r) => r.id !== id) }), "Review deleted")
      ) {
        throw new Error(STORAGE_ERROR);
      }
      return;
    }
    await apiDelete<ApiReview>(`/crm/reviews/${encodeURIComponent(id)}`);
    toast.success("Review deleted");
    await reviewsResource.refresh();
  }

  return {
    items: usingApi ? state.items : db.reviews,
    loading,
    usingApi,
    error: apiMode && state.status === "error" ? errorMessage(state.error) : null,
    reload: () => void reviewsResource.refresh(),
    create,
    update,
    setStatus,
    setFeatured,
    remove,
  };
}

/**
 * Demo records keep their balance in the local store, so the local branch writes
 * the same rule the API applies. API records never compute these fields here: the
 * server derives `remainingAmount` and `paymentStatus` on every write.
 */
function demoBalance(record: SaleRecord): SaleRecord {
  const saleAmount = Math.max(0, Math.trunc(Number(record.saleAmount) || 0));
  const advanceAmount = Math.max(0, Math.trunc(Number(record.advanceAmount) || 0));
  const remainingAmount = Math.max(0, saleAmount - advanceAmount);
  const paymentStatus: PaymentStatus =
    remainingAmount === 0 ? "Paid" : advanceAmount > 0 ? "Partially Paid" : "Pending";
  return { ...record, saleAmount, advanceAmount, remainingAmount, paymentStatus };
}

export function useSalesCatalog(): CollectionCatalog<SaleRecord> & {
  create: (record: SaleRecord) => Promise<void>;
  update: (record: SaleRecord) => Promise<void>;
  remove: (id: string) => Promise<void>;
} {
  const db = useDb();
  const apiMode = isFirebaseAuthEnabled();
  const state = useCatalogResource(salesResource, apiMode);
  // Sales store only the package slug, so the readable package title and
  // destination name come from the packages and destinations catalogs.
  const packages = useCatalogResource(packagesResource, apiMode);
  const destinations = useCatalogResource(destinationsResource, apiMode);
  // API mode never falls back to browser demo data, even after a failed request.
  const usingApi = apiMode;
  const loading = apiMode && (state.status === "idle" || state.status === "loading");

  async function create(record: SaleRecord): Promise<void> {
    if (!usingApi) {
      const saved = demoBalance({ ...record, id: record.id || uid("sale") });
      if (!saveDb((s) => ({ ...s, sales: [...(s.sales ?? []), saved] }), "Sale added")) {
        throw new Error(STORAGE_ERROR);
      }
      return;
    }
    await apiPost<ApiSale>("/crm/sales", salePayload(record));
    toast.success(`${record.customerName.trim()} added`, {
      description: "Saved to the Dream Planet API",
    });
    await salesResource.refresh();
  }

  async function update(record: SaleRecord): Promise<void> {
    if (!usingApi) {
      const saved = demoBalance({ ...record });
      if (
        !saveDb(
          (s) => ({
            ...s,
            sales: (s.sales ?? []).map((sale) => (sale.id === saved.id ? saved : sale)),
          }),
          "Sale updated",
        )
      ) {
        throw new Error(STORAGE_ERROR);
      }
      return;
    }
    await apiPatch<ApiSale>(
      `/crm/sales/${encodeURIComponent(record.id)}`,
      saleUpdatePayload(record),
    );
    toast.success("Sale updated", { description: "Saved to the Dream Planet API" });
    await salesResource.refresh();
  }

  async function remove(id: string): Promise<void> {
    if (!usingApi) {
      if (
        !saveDb(
          (s) => ({ ...s, sales: (s.sales ?? []).filter((sale) => sale.id !== id) }),
          "Sale deleted",
        )
      ) {
        throw new Error(STORAGE_ERROR);
      }
      return;
    }
    await apiDelete<ApiSale>(`/crm/sales/${encodeURIComponent(id)}`);
    toast.success("Sale deleted");
    await salesResource.refresh();
  }

  return {
    items: usingApi
      ? withSaleLabels(state.items, packages.items, destinations.items)
      : (db.sales ?? []),
    loading,
    usingApi,
    error: apiMode && state.status === "error" ? errorMessage(state.error) : null,
    reload: () => void salesResource.refresh(),
    create,
    update,
    remove,
  };
}

/**
 * Balance of a demo booking once its receipts are counted. The API does this
 * arithmetic server-side (`max(0, saleAmount - advanceAmount - recordedPayments)`),
 * so the browser store repeats it to keep demo rows identical.
 */
function demoPaymentBalance(
  totalAmount: number,
  amountPaid: number,
): Pick<PaymentRecord, "remainingAmount" | "status"> {
  const remainingAmount = Math.max(0, totalAmount - amountPaid);
  const status: PaymentStatus =
    remainingAmount === 0 ? "Paid" : amountPaid > 0 ? "Partially Paid" : "Pending";
  return { remainingAmount, status };
}

/** One receipt as typed into the Payments editor; the API owns ids and balances. */
export type PaymentDraft = PaymentPayload;

export function usePaymentsCatalog(): CollectionCatalog<PaymentRecord> & {
  create: (draft: PaymentDraft) => Promise<void>;
  update: (receiptId: string, draft: PaymentDraft) => Promise<void>;
  remove: (receiptId: string) => Promise<void>;
} {
  const db = useDb();
  const apiMode = isFirebaseAuthEnabled();
  const state = useCatalogResource(paymentsResource, apiMode);
  // Rows are per booking: receipts supply the money received, while the sales and
  // their package labels supply the customer, package and booking total.
  const sales = useCatalogResource(salesResource, apiMode);
  const packages = useCatalogResource(packagesResource, apiMode);
  const destinations = useCatalogResource(destinationsResource, apiMode);
  // API mode never falls back to browser demo data, even after a failed request.
  const usingApi = apiMode;
  const loading =
    apiMode &&
    (state.status === "idle" ||
      state.status === "loading" ||
      sales.status === "idle" ||
      sales.status === "loading");

  // Every receipt moves the booking's balance on the Sales page, so both lists refresh.
  async function refreshAfterWrite(): Promise<void> {
    await Promise.all([paymentsResource.refresh(), salesResource.refresh()]);
  }

  async function create(draft: PaymentDraft): Promise<void> {
    if (!usingApi) {
      const sale = (db.sales ?? []).find((item) => item.id === draft.saleId);
      if (!sale) throw new Error("Choose the sale this payment belongs to.");
      const input = paymentPayload(draft);
      if (input.amount <= 0) throw new Error("Payment amount must be greater than zero.");
      // Demo rows are kept per customer phone, matching the seed data layout.
      const existing = (db.payments ?? []).find((row) => row.phone === sale.phone);
      const totalAmount = existing?.totalAmount ?? sale.saleAmount;
      // An existing row already counts its earlier receipts in `amountPaid`.
      const alreadyPaid = existing ? existing.amountPaid : sale.advanceAmount;
      const outstanding = Math.max(0, totalAmount - alreadyPaid);
      if (input.amount > outstanding) {
        throw new Error(`Payment amount cannot exceed the outstanding balance (${outstanding}).`);
      }
      const amountPaid = alreadyPaid + input.amount;
      const entry = {
        id: uid("receipt"),
        amount: input.amount,
        date: input.paymentDate,
        method: input.method,
        reference: input.reference,
        notes: input.notes,
      };
      const history = existing
        ? [entry, ...existing.history].sort((a, b) => b.date.localeCompare(a.date))
        : [entry];
      const latest = history[0] ?? entry;
      const next: PaymentRecord = {
        ...(existing ?? {
          id: uid("pay"),
          customerName: sale.customerName,
          phone: sale.phone,
          packageName: sale.packageName,
          totalAmount,
        }),
        amountPaid,
        ...demoPaymentBalance(totalAmount, amountPaid),
        paymentDate: latest.date,
        method: latest.method,
        reference: latest.reference,
        notes: latest.notes ?? "",
        history,
      };
      if (
        !saveDb(
          (s) => ({
            ...s,
            payments: existing
              ? (s.payments ?? []).map((row) => (row.id === existing.id ? next : row))
              : [...(s.payments ?? []), next],
          }),
          "Payment added",
        )
      ) {
        throw new Error(STORAGE_ERROR);
      }
      return;
    }
    await apiPost<ApiPayment>("/crm/payments", paymentPayload(draft));
    toast.success("Payment recorded", { description: "Saved to the Dream Planet API" });
    await refreshAfterWrite();
  }
  async function update(receiptId: string, draft: PaymentDraft): Promise<void> {
    if (!usingApi) {
      const input = paymentPayload(draft);
      if (input.amount <= 0) throw new Error("Payment amount must be greater than zero.");
      const row = (db.payments ?? []).find((item) =>
        item.history.some((entry) => entry.id === receiptId),
      );
      const current = row?.history.find((entry) => entry.id === receiptId);
      if (!row || !current) throw new Error("That payment no longer exists.");
      // The edited receipt is swapped out for its new amount before the balance is checked,
      // which mirrors the API's "exclude the payment being edited" rule.
      const alreadyPaid = Math.max(0, row.amountPaid - current.amount);
      const outstanding = Math.max(0, row.totalAmount - alreadyPaid);
      if (input.amount > outstanding) {
        throw new Error(`Payment amount cannot exceed the outstanding balance (${outstanding}).`);
      }
      const edited = {
        ...current,
        amount: input.amount,
        date: input.paymentDate,
        method: input.method,
        reference: input.reference,
        notes: input.notes,
      };
      const history = row.history
        .map((entry) => (entry.id === receiptId ? edited : entry))
        .sort((a, b) => b.date.localeCompare(a.date));
      const latest = history[0] ?? edited;
      const amountPaid = alreadyPaid + input.amount;
      const next: PaymentRecord = {
        ...row,
        amountPaid,
        ...demoPaymentBalance(row.totalAmount, amountPaid),
        paymentDate: latest.date,
        method: latest.method,
        reference: latest.reference,
        notes: latest.notes ?? "",
        history,
      };
      if (
        !saveDb(
          (s) => ({
            ...s,
            payments: (s.payments ?? []).map((item) => (item.id === row.id ? next : item)),
          }),
          "Payment updated",
        )
      ) {
        throw new Error(STORAGE_ERROR);
      }
      return;
    }
    await apiPatch<ApiPayment>(
      `/crm/payments/${encodeURIComponent(receiptId)}`,
      paymentUpdatePayload(draft),
    );
    toast.success("Payment updated", { description: "Saved to the Dream Planet API" });
    await refreshAfterWrite();
  }

  async function remove(receiptId: string): Promise<void> {
    if (!usingApi) {
      const row = (db.payments ?? []).find((item) =>
        item.history.some((entry) => entry.id === receiptId),
      );
      const removed = row?.history.find((entry) => entry.id === receiptId);
      if (!row || !removed) throw new Error("That payment no longer exists.");
      const history = row.history.filter((entry) => entry.id !== receiptId);
      let payments: PaymentRecord[];
      if (history.length === 0) {
        // Nothing is received against the booking anymore, so its row leaves the table.
        payments = (db.payments ?? []).filter((item) => item.id !== row.id);
      } else {
        const amountPaid = Math.max(0, row.amountPaid - removed.amount);
        const latest = [...history].sort((a, b) => b.date.localeCompare(a.date))[0]!;
        const next: PaymentRecord = {
          ...row,
          amountPaid,
          ...demoPaymentBalance(row.totalAmount, amountPaid),
          paymentDate: latest.date,
          method: latest.method,
          reference: latest.reference,
          notes: latest.notes ?? "",
          history,
        };
        payments = (db.payments ?? []).map((item) => (item.id === row.id ? next : item));
      }
      if (!saveDb((s) => ({ ...s, payments }), "Payment deleted")) {
        throw new Error(STORAGE_ERROR);
      }
      return;
    }
    await apiDelete<ApiPayment>(`/crm/payments/${encodeURIComponent(receiptId)}`);
    toast.success("Payment deleted");
    await refreshAfterWrite();
  }

  const error = apiMode
    ? state.status === "error"
      ? errorMessage(state.error)
      : sales.status === "error"
        ? errorMessage(sales.error)
        : null
    : null;

  return {
    items: usingApi
      ? derivePaymentRows(
          withSaleLabels(sales.items, packages.items, destinations.items),
          state.items,
        )
      : (db.payments ?? []),
    loading,
    usingApi,
    error,
    reload: () => {
      void paymentsResource.refresh();
      void salesResource.refresh();
    },
    create,
    update,
    remove,
  };
}

/**
 * Demo confirmed clients keep their balance in the local store, so the local branch
 * repeats the rule the API applies: the server derives `remainingAmount` and
 * `paymentStatus` from the two amounts on every write.
 */
function demoClientBalance(record: ConfirmedClient): ConfirmedClient {
  const totalAmount = Math.max(0, Math.trunc(Number(record.totalAmount) || 0));
  const advanceReceived = Math.max(0, Math.trunc(Number(record.advanceReceived) || 0));
  const remainingAmount = Math.max(0, totalAmount - advanceReceived);
  const paymentStatus: PaymentStatus =
    remainingAmount === 0 ? "Paid" : advanceReceived > 0 ? "Partially Paid" : "Pending";
  return { ...record, totalAmount, advanceReceived, remainingAmount, paymentStatus };
}

export function useConfirmedClientsCatalog(): CollectionCatalog<ConfirmedClient> & {
  create: (record: ConfirmedClient) => Promise<void>;
  update: (record: ConfirmedClient) => Promise<void>;
  remove: (id: string) => Promise<void>;
} {
  const db = useDb();
  const apiMode = isFirebaseAuthEnabled();
  const state = useCatalogResource(confirmedClientsResource, apiMode);
  // Confirmed clients store only the package slug, so the readable package title and
  // destination name come from the packages and destinations catalogs.
  const packages = useCatalogResource(packagesResource, apiMode);
  const destinations = useCatalogResource(destinationsResource, apiMode);
  // API mode never falls back to browser demo data, even after a failed request.
  const usingApi = apiMode;
  const loading =
    apiMode &&
    (state.status === "idle" ||
      state.status === "loading" ||
      packages.status === "idle" ||
      packages.status === "loading" ||
      destinations.status === "idle" ||
      destinations.status === "loading");

  async function create(record: ConfirmedClient): Promise<void> {
    if (!usingApi) {
      const saved = demoClientBalance({ ...record, id: record.id || uid("client") });
      if (
        !saveDb(
          (s) => ({ ...s, confirmedClients: [...(s.confirmedClients ?? []), saved] }),
          "Confirmed client added",
        )
      ) {
        throw new Error(STORAGE_ERROR);
      }
      return;
    }
    await apiPost<ApiConfirmedClient>("/crm/confirmed-clients", confirmedClientPayload(record));
    toast.success(`${record.fullName.trim()} added`, {
      description: "Saved to the Dream Planet API",
    });
    await confirmedClientsResource.refresh();
  }

  async function update(record: ConfirmedClient): Promise<void> {
    if (!usingApi) {
      const saved = demoClientBalance({ ...record });
      if (
        !saveDb(
          (s) => ({
            ...s,
            confirmedClients: (s.confirmedClients ?? []).map((client) =>
              client.id === saved.id ? saved : client,
            ),
          }),
          "Confirmed client updated",
        )
      ) {
        throw new Error(STORAGE_ERROR);
      }
      return;
    }
    await apiPatch<ApiConfirmedClient>(
      `/crm/confirmed-clients/${encodeURIComponent(record.id)}`,
      confirmedClientUpdatePayload(record),
    );
    toast.success("Confirmed client updated", { description: "Saved to the Dream Planet API" });
    await confirmedClientsResource.refresh();
  }

  async function remove(id: string): Promise<void> {
    if (!usingApi) {
      if (
        !saveDb(
          (s) => ({
            ...s,
            confirmedClients: (s.confirmedClients ?? []).filter((client) => client.id !== id),
          }),
          "Confirmed client deleted",
        )
      ) {
        throw new Error(STORAGE_ERROR);
      }
      return;
    }
    await apiDelete<ApiConfirmedClient>(`/crm/confirmed-clients/${encodeURIComponent(id)}`);
    toast.success("Confirmed client deleted");
    await confirmedClientsResource.refresh();
  }

  return {
    items: usingApi
      ? withConfirmedClientLabels(state.items, packages.items, destinations.items)
      : (db.confirmedClients ?? []),
    loading,
    usingApi,
    error: apiMode && state.status === "error" ? errorMessage(state.error) : null,
    reload: () => void confirmedClientsResource.refresh(),
    create,
    update,
    remove,
  };
}

export interface SettingsCatalog {
  /** Current settings, or `null` while the API request is still loading or failed. */
  settings: Settings | null;
  loading: boolean;
  /** True when reads and writes go to the API; false for the local demo store. */
  usingApi: boolean;
  error: string | null;
  reload: () => void;
  save: (settings: Settings) => Promise<void>;
  restoreDefaults: () => Promise<void>;
}

/**
 * General Settings: one document (`settings/general`) shared by the CRM and the
 * Website. With Firebase configured it is read from and saved to `/crm/settings`;
 * failures are surfaced as errors and never replaced with demo data. Without
 * Firebase config the local demo store keeps its original behaviour.
 */
export function useSettingsCatalog(): SettingsCatalog {
  const db = useDb();
  const apiMode = isFirebaseAuthEnabled();
  const state = settingsResource.useValue();
  const attempted = useRef(false);
  useEffect(() => {
    if (!apiMode || attempted.current) return;
    if (state.status === "idle" || state.status === "error") {
      attempted.current = true;
      void settingsResource.load();
    }
  }, [apiMode, state.status]);
  // API mode never falls back to browser demo data, even after a failed request.
  const usingApi = apiMode;
  const loading = apiMode && (state.status === "idle" || state.status === "loading");

  async function save(settings: Settings): Promise<void> {
    if (!usingApi) {
      if (!saveDb((s) => ({ ...s, settings }), "General settings saved")) {
        throw new Error(STORAGE_ERROR);
      }
      return;
    }
    await apiPatch<ApiSettings>("/crm/settings", settingsPayload(settings));
    toast.success("General settings saved", { description: "Saved to the Dream Planet API" });
    await settingsResource.refresh();
  }

  async function restoreDefaults(): Promise<void> {
    if (!usingApi) {
      // Demo mode restores the seed settings with their demo R2 images attached,
      // matching what a fresh demo load shows.
      const restored = attachDemoR2Images(createSeed()).settings;
      if (!saveDb((s) => ({ ...s, settings: restored }), "Default settings restored")) {
        throw new Error(STORAGE_ERROR);
      }
      return;
    }
    await apiPost<ApiSettings>("/crm/settings/restore-defaults", {});
    toast.success("Default settings restored", { description: "Saved to the Dream Planet API" });
    await settingsResource.refresh();
  }

  return {
    settings: usingApi ? state.settings : db.settings,
    loading,
    usingApi,
    error: apiMode && state.status === "error" ? errorMessage(state.error) : null,
    reload: () => void settingsResource.refresh(),
    save,
    restoreDefaults,
  };
}

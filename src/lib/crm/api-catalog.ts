/**
 * Translation layer between the Dream-Planet backend catalog API and the CRM's
 * existing view-model types (`./types`).
 *
 * The backend stores Cloudflare R2 media keys (e.g. `"kashmir"`), while the CRM
 * renders absolute R2 URLs resolved from the backend media API (`/crm/media`).
 * These helpers bridge both directions so the UI can keep working with plain
 * URLs and the API only ever sees validated media keys.
 */

import {
  ENQUIRY_STATUSES,
  ENQUIRY_TYPES,
  PACKAGE_CATEGORIES,
  PAYMENT_METHODS,
  REVIEW_STATUSES,
} from "./types";
import type {
  City,
  ConfirmedClient,
  Destination,
  Enquiry,
  EnquiryStatus,
  EnquiryType,
  FormField,
  FormSetting,
  ItineraryPdf,
  PaymentReceipt,
  PaymentRecord,
  PaymentStatus,
  Region,
  Review,
  ReviewStatus,
  SaleRecord,
  Settings,
  TravelPackage,
} from "./types";

/** Mirrors backend `MEDIA_KEY_PATTERN`: lowercase segments joined by `-` or `_`. */
const MEDIA_KEY_PATTERN = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;

// ---------------------------------------------------------------------------
// Backend response shapes (mirrors `backend/src/modules/*/*.schemas.ts`)
// ---------------------------------------------------------------------------

export interface ApiDestination {
  slug: string;
  name: string;
  region: Region;
  country: string;
  image: string;
  mood: string;
  blurb: string;
  bestTime: string;
  /** Media key of the R2 PDF media record, or `null` when there is no attachment. */
  itineraryPdf?: string | null;
  published: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface ApiItineraryDay {
  title: string;
  text: string;
}

export type ApiPackageCategory = (typeof PACKAGE_CATEGORIES)[number];

export interface ApiPackage {
  slug: string;
  title: string;
  destination: string;
  image: string;
  gallery: string[];
  nights: number;
  days: number;
  price: number;
  priceNote: string;
  category: ApiPackageCategory;
  popularity: number;
  summary: string;
  highlights: string[];
  itinerary: ApiItineraryDay[];
  inclusions: string[];
  exclusions: string[];
  info: string[];
  fromItinerary?: boolean;
  departures?: string[];
  published: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface ApiDepartureCity {
  slug: string;
  name: string;
  code: string;
  landmark: string;
  hue: number;
  image?: string;
  published: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface ApiEnquiryNote {
  id: string;
  text: string;
  at: string;
}

export interface ApiEnquiry {
  id: string;
  type: EnquiryType;
  name: string;
  phone: string;
  email: string;
  destinationId: string;
  /** Manually entered destination; absent on enquiries stored before it existed. */
  customDestination?: string;
  packageId: string;
  /** Captured by the public Website forms; the CRM doesn't edit it yet. */
  departureCityId?: string;
  status: EnquiryStatus;
  fields: { label: string; value: string }[];
  message: string;
  notes: ApiEnquiryNote[];
  followUpDate: string;
  submittedAt: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ApiFormField {
  key: string;
  label: string;
  kind: string;
  placeholder: string;
  help: string;
  required: boolean;
  options: string[];
}

export interface ApiFormSetting {
  id: string;
  name: string;
  usedOn: string;
  heading: string;
  description: string;
  fields: ApiFormField[];
  submitLabel: string;
  successMessage: string;
  popupEnabled: boolean;
  popupHeading: string;
  popupDescription: string;
  /** `false` hides the form from the public Website and stops its submissions. */
  active?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface ApiSocialLink {
  label: string;
  url: string;
}

/** The four editable settings groups stored in the `settings/general` document. */
export interface ApiSettingsGroups {
  business: {
    name: string;
    tagline: string;
    phone: string;
    otherPhones: string;
    email: string;
    address: string;
    whatsapp: string;
    website: string;
  };
  social: {
    instagram: string;
    facebook: string;
    youtube: string;
    other: ApiSocialLink[];
  };
  seo: {
    title: string;
    description: string;
    /** Media key of the R2 image record, or `""` when no social image is set. */
    image: string;
  };
  website: {
    headerCtaLabel: string;
    headerCtaLink: string;
    headerPhone: string;
    footerDescription: string;
    footerCopyright: string;
    services: string[];
    popupEnabled: boolean;
    popupDelaySeconds: number;
    popupHeading: string;
    popupDescription: string;
  };
}

/** Response of `GET /crm/settings`: the settings groups plus server-owned metadata. */
export interface ApiSettings extends ApiSettingsGroups {
  id: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ApiReview {
  id: string;
  name: string;
  rating: number;
  title: string;
  text: string;
  destinationId: string;
  /** Manually entered destination; absent on reviews stored before it existed. */
  customDestination?: string;
  /** Media keys of the photos attached to the review. */
  images: string[];
  status: ReviewStatus;
  featured: boolean;
  createdAt: string;
  updatedAt?: string;
}

export type ApiSalePaymentStatus = "Pending" | "Partially Paid" | "Paid";

export interface ApiSale {
  id: string;
  customerName: string;
  phone: string;
  /** Package slug; the API never stores the package title or destination name. */
  packageId: string;
  travelDate: string;
  travellers: number;
  saleAmount: number;
  advanceAmount: number;
  /** Derived by the API: `saleAmount - advanceAmount`. */
  remainingAmount: number;
  saleDate: string;
  source: string;
  notes: string;
  paymentStatus: ApiSalePaymentStatus;
  createdAt?: string;
  updatedAt?: string;
}

/** A document attached to a confirmed-client booking (ticket, voucher, ID proof). */
export interface ApiConfirmedClientDocument {
  id: string;
  name: string;
  kind: string;
}

export interface ApiConfirmedClient {
  id: string;
  fullName: string;
  phone: string;
  email: string;
  address: string;
  travellers: number;
  emergencyContact: string;
  /** Package slug; the API never stores the package title or destination name. */
  packageId: string;
  departureCity: string;
  startDate: string;
  endDate: string;
  days: number;
  nights: number;
  hotel: string;
  transport: string;
  pickup: string;
  inclusions: string;
  exclusions: string;
  specialInstructions: string;
  notes: string;
  totalAmount: number;
  advanceReceived: number;
  /** Derived by the API: `totalAmount - advanceReceived`. */
  remainingAmount: number;
  paymentStatus: ApiSalePaymentStatus;
  documents: ApiConfirmedClientDocument[];
  createdAt?: string;
  updatedAt?: string;
}

/** One recorded receipt: money received against a `sales/<id>` document. */
export interface ApiPayment {
  id: string;
  /** Sale the money was received against; the API never stores the customer name. */
  saleId: string;
  amount: number;
  method: string;
  paymentDate: string;
  reference: string;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ApiMediaRecord {
  key: string;
  objectKey: string;
  sourcePath?: string;
  /** Public Cloudflare R2 URL resolved by the backend (`null` when unavailable). */
  url: string | null;
  published?: boolean;
  /** Present on files uploaded through the CRM upload API. */
  kind?: "image" | "pdf";
  folder?: string;
  filename?: string;
  contentType?: string;
  size?: number;
  createdAt?: string;
  updatedAt?: string;
}

// ---------------------------------------------------------------------------
// Request payloads (mirror backend create/update schemas)
// ---------------------------------------------------------------------------

export interface DestinationPayload {
  slug: string;
  name: string;
  region: Region;
  country: string;
  image: string;
  mood: string;
  blurb: string;
  bestTime: string;
  /** Media key of the R2 itinerary PDF, or `null` to clear it. */
  itineraryPdf: string | null;
  published: boolean;
}

export type DestinationUpdatePayload = Omit<DestinationPayload, "slug">;

export interface PackagePayload {
  slug: string;
  title: string;
  destination: string;
  image: string;
  gallery: string[];
  nights: number;
  days: number;
  price: number;
  priceNote: string;
  category: ApiPackageCategory;
  popularity: number;
  summary: string;
  highlights: string[];
  itinerary: ApiItineraryDay[];
  inclusions: string[];
  exclusions: string[];
  info: string[];
  fromItinerary: boolean;
  departures: string[];
  published: boolean;
}

export type PackageUpdatePayload = Omit<PackagePayload, "slug">;

export interface CityPayload {
  slug: string;
  name: string;
  code: string;
  landmark: string;
  hue: number;
  image?: string;
  published: boolean;
}

export type CityUpdatePayload = Omit<CityPayload, "slug" | "image"> & { image: string | null };

/** Body for `POST /crm/enquiries`. Ids and `submittedAt` are generated by the API. */
export interface EnquiryPayload {
  type: EnquiryType;
  name: string;
  phone: string;
  email: string;
  destinationId: string;
  customDestination: string;
  packageId: string;
  status: EnquiryStatus;
  message: string;
  fields: { label: string; value: string }[];
  notes: ApiEnquiryNote[];
  followUpDate: string;
}

export type EnquiryUpdatePayload = Partial<EnquiryPayload>;

/** Body for `POST /crm/form-settings`. Timestamps are owned by the API. */
export interface FormSettingPayload {
  id: string;
  name: string;
  usedOn: string;
  heading: string;
  description: string;
  fields: ApiFormField[];
  submitLabel: string;
  successMessage: string;
  popupEnabled: boolean;
  popupHeading: string;
  popupDescription: string;
  active: boolean;
}

export type FormSettingUpdatePayload = Omit<FormSettingPayload, "id">;

/** Body for `PATCH /crm/settings`. Ids and timestamps are owned by the API. */
export type SettingsPayload = ApiSettingsGroups;

/** Body for `POST /crm/reviews`. Ids and timestamps are owned by the API. */
export interface ReviewPayload {
  name: string;
  rating: number;
  title: string;
  text: string;
  destinationId: string;
  customDestination: string;
  images: string[];
  status: ReviewStatus;
  featured: boolean;
}

export type ReviewUpdatePayload = Partial<ReviewPayload>;

/**
 * Body for `POST /crm/sales`. Ids and timestamps are owned by the API, and so is
 * the balance (`remainingAmount`, `paymentStatus`), which the server derives
 * from `saleAmount` and `advanceAmount`.
 */
export interface SalePayload {
  customerName: string;
  phone: string;
  packageId: string;
  travelDate: string;
  travellers: number;
  saleAmount: number;
  advanceAmount: number;
  saleDate: string;
  source: string;
  notes: string;
}

export type SaleUpdatePayload = Partial<SalePayload>;

/**
 * Body for `POST /crm/payments`. Ids and timestamps are owned by the API, and so
 * is every balance (`remainingAmount`, `status`, `history`): the server derives
 * them from the sale's amounts plus its recorded receipts.
 */
export interface PaymentPayload {
  saleId: string;
  amount: number;
  method: string;
  paymentDate: string;
  reference: string;
  notes: string;
}

export type PaymentUpdatePayload = Partial<PaymentPayload>;

/**
 * Body for `POST /crm/confirmed-clients`. Ids and timestamps are owned by the API,
 * and so is the balance (`remainingAmount`, `paymentStatus`): the server derives
 * both from the two amounts on every write.
 */
export interface ConfirmedClientPayload {
  fullName: string;
  phone: string;
  email: string;
  address: string;
  travellers: number;
  emergencyContact: string;
  packageId: string;
  departureCity: string;
  startDate: string;
  endDate: string;
  days: number;
  nights: number;
  hotel: string;
  transport: string;
  pickup: string;
  inclusions: string;
  exclusions: string;
  specialInstructions: string;
  notes: string;
  totalAmount: number;
  advanceReceived: number;
  documents: ApiConfirmedClientDocument[];
}

export type ConfirmedClientUpdatePayload = Partial<ConfirmedClientPayload>;

// ---------------------------------------------------------------------------
// Media key <-> URL mapping
// ---------------------------------------------------------------------------

let mediaUrlByKey = new Map<string, string>();
let mediaKeyByUrl = new Map<string, string>();
let mediaMetaByKey = new Map<string, { filename?: string; contentType?: string; size?: number }>();

export interface MediaOverride {
  key: string;
  url: string | null;
  filename?: string;
  contentType?: string;
  size?: number;
}

/**
 * Applies the media records fetched from `/crm/media`. Keys with a null R2 URL are
 * left out so the UI shows a placeholder instead of falling back to another image.
 */
export function setMediaUrlOverrides(entries: MediaOverride[]): void {
  const resolved = new Map<string, string>();
  const meta = new Map<string, { filename?: string; contentType?: string; size?: number }>();
  for (const entry of entries) {
    if (typeof entry.url === "string" && entry.url.length > 0) resolved.set(entry.key, entry.url);
    const info: { filename?: string; contentType?: string; size?: number } = {};
    if (typeof entry.filename === "string" && entry.filename.trim()) {
      info.filename = entry.filename.trim();
    }
    if (typeof entry.contentType === "string" && entry.contentType.trim()) {
      info.contentType = entry.contentType.trim();
    }
    if (typeof entry.size === "number") info.size = entry.size;
    if (Object.keys(info).length > 0) meta.set(entry.key, info);
  }
  mediaUrlByKey = resolved;
  mediaKeyByUrl = new Map(Array.from(resolved, ([key, url]) => [url, key]));
  mediaMetaByKey = meta;
}

/**
 * Turns a backend media key into a renderable Cloudflare R2 URL (passes through
 * absolute URLs). Returns `""` when the key has no R2 URL so callers render a
 * placeholder; there is no bundled/local fallback image.
 */
export function mediaKeyToUrl(key: string | null | undefined): string {
  const value = (key ?? "").trim();
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  return mediaUrlByKey.get(value) ?? "";
}

/** Turns a rendered URL back into the media key the backend validates. */
export function mediaUrlToKey(url: string): string {
  const value = url.trim();
  if (!value) return "";
  const fromApi = mediaKeyByUrl.get(value);
  if (fromApi) return fromApi;
  const match = /\/media\/site\/([^/?#]+)\//.exec(value);
  const candidate = match?.[1] ?? "";
  return MEDIA_KEY_PATTERN.test(candidate) ? candidate : "";
}

// ---------------------------------------------------------------------------
// Destinations
// ---------------------------------------------------------------------------

function stamp(record: { createdAt?: string; updatedAt?: string }): string {
  return record.updatedAt ?? record.createdAt ?? "";
}

/**
 * Builds the CRM's itinerary PDF view model from a backend media key. The URL is
 * resolved from the R2 media library; the browser never stores PDF contents.
 */
export function toItineraryPdf(mediaKey: string | null | undefined): ItineraryPdf | null {
  const key = (mediaKey ?? "").trim();
  if (!key) return null;
  const meta = mediaMetaByKey.get(key);
  return {
    mediaKey: key,
    name: meta?.filename ?? `${key}.pdf`,
    url: mediaKeyToUrl(key),
    ...(meta?.contentType ? { contentType: meta.contentType } : {}),
    ...(meta?.size !== undefined ? { size: meta.size } : {}),
  };
}

export function toDestination(api: ApiDestination): Destination {
  return {
    id: api.slug,
    slug: api.slug,
    name: api.name,
    country: api.country,
    region: api.region,
    mood: api.mood,
    description: api.blurb,
    bestTime: api.bestTime,
    image: mediaKeyToUrl(api.image),
    status: api.published ? "published" : "draft",
    seoTitle: "",
    seoDescription: "",
    updatedAt: stamp(api),
    itinerary: [],
    itineraryPdf: toItineraryPdf(api.itineraryPdf),
  };
}

export function destinationPayload(record: Destination): DestinationPayload {
  return {
    slug: record.slug.trim(),
    name: record.name.trim(),
    region: record.region,
    country: record.country.trim(),
    image: mediaUrlToKey(record.image),
    mood: record.mood.trim(),
    blurb: record.description.trim(),
    bestTime: record.bestTime.trim(),
    itineraryPdf: record.itineraryPdf?.mediaKey ?? null,
    published: record.status === "published",
  };
}

export function destinationUpdatePayload(record: Destination): DestinationUpdatePayload {
  const { slug: _slug, ...payload } = destinationPayload(record);
  return payload;
}

// ---------------------------------------------------------------------------
// Packages
// ---------------------------------------------------------------------------

function cleanList(items: string[]): string[] {
  return items.map((item) => item.trim()).filter((item) => item.length > 0);
}

function packageCategory(value: string): ApiPackageCategory {
  return (PACKAGE_CATEGORIES as readonly string[]).includes(value)
    ? (value as ApiPackageCategory)
    : "Family";
}

export function toPackage(api: ApiPackage): TravelPackage {
  return {
    id: api.slug,
    slug: api.slug,
    title: api.title,
    destinationId: api.destination,
    category: api.category,
    summary: api.summary,
    image: mediaKeyToUrl(api.image),
    gallery: api.gallery.map((key) => mediaKeyToUrl(key)).filter((url) => url.length > 0),
    price: api.price,
    priceNote: api.priceNote,
    days: api.days,
    nights: api.nights,
    popularity: api.popularity,
    signature: api.fromItinerary ?? false,
    highlights: [...api.highlights],
    itinerary: api.itinerary.map((day) => ({ title: day.title, text: day.text })),
    inclusions: [...api.inclusions],
    exclusions: [...api.exclusions],
    info: [...api.info],
    departureCityIds: [...(api.departures ?? [])],
    status: api.published ? "published" : "draft",
    visible: true,
    updatedAt: stamp(api),
  };
}

export function packagePayload(record: TravelPackage): PackagePayload {
  return {
    slug: record.slug.trim(),
    title: record.title.trim(),
    destination: record.destinationId,
    image: mediaUrlToKey(record.image),
    gallery: record.gallery.map((url) => mediaUrlToKey(url)).filter((key) => key.length > 0),
    nights: Math.trunc(record.nights),
    days: Math.trunc(record.days),
    price: record.price,
    priceNote: record.priceNote.trim(),
    category: packageCategory(record.category),
    popularity: record.popularity,
    summary: record.summary.trim(),
    highlights: cleanList(record.highlights),
    itinerary: record.itinerary.map((day) => ({
      title: day.title.trim(),
      text: day.text.trim(),
    })),
    inclusions: cleanList(record.inclusions),
    exclusions: cleanList(record.exclusions),
    info: cleanList(record.info),
    fromItinerary: record.signature,
    departures: [...record.departureCityIds],
    published: record.status === "published",
  };
}

export function packageUpdatePayload(record: TravelPackage): PackageUpdatePayload {
  const { slug: _slug, ...payload } = packagePayload(record);
  return payload;
}

// ---------------------------------------------------------------------------
// Departure cities
// ---------------------------------------------------------------------------

/**
 * Deterministic hue so new departure cities get a stable card tint. Mirrors the
 * backend's default when `hue` is omitted from a create payload.
 */
export function cityHue(slug: string): number {
  let hash = 0;
  for (const ch of slug) hash = (hash * 31 + ch.charCodeAt(0)) % 360;
  return hash;
}

export function toCity(api: ApiDepartureCity): City {
  return {
    id: api.slug,
    slug: api.slug,
    name: api.name,
    code: api.code,
    landmark: api.landmark,
    image: mediaKeyToUrl(api.image),
    active: api.published,
    updatedAt: stamp(api),
  };
}

export function cityPayload(record: City): CityPayload {
  const slug = record.slug.trim();
  const image = mediaUrlToKey(record.image);
  return {
    slug,
    name: record.name.trim(),
    code: record.code.trim().toUpperCase(),
    landmark: record.landmark.trim(),
    hue: cityHue(slug),
    ...(image ? { image } : {}),
    published: record.active,
  };
}

export function cityUpdatePayload(record: City): CityUpdatePayload {
  const { slug: _slug, ...payload } = cityPayload(record);
  return { ...payload, image: mediaUrlToKey(record.image) || null };
}

// ---------------------------------------------------------------------------
// Enquiries
// ---------------------------------------------------------------------------

function enquiryType(value: string): EnquiryType {
  return (ENQUIRY_TYPES as readonly string[]).includes(value)
    ? (value as EnquiryType)
    : "Custom trip";
}

function enquiryStatus(value: string): EnquiryStatus {
  return (ENQUIRY_STATUSES as readonly string[]).includes(value) ? (value as EnquiryStatus) : "New";
}

/** Maps a backend enquiry document onto the CRM view model. API records are never samples. */
export function toEnquiry(api: ApiEnquiry): Enquiry {
  return {
    id: api.id,
    sample: false,
    type: enquiryType(api.type),
    name: api.name,
    phone: api.phone,
    email: api.email,
    destinationId: api.destinationId,
    customDestination: api.customDestination ?? "",
    packageId: api.packageId,
    departureCityId: api.departureCityId ?? "",
    submittedAt: api.submittedAt,
    status: enquiryStatus(api.status),
    fields: api.fields.map((field) => ({ label: field.label, value: field.value })),
    message: api.message,
    notes: api.notes.map((note) => ({ id: note.id, text: note.text, at: note.at })),
    followUpDate: api.followUpDate,
  };
}

/**
 * Builds the create/update body. `departureCityId` is deliberately never sent so a
 * city captured by the public Website form isn't cleared by a CRM edit, and
 * server-owned fields (`id`, `submittedAt`) are left out entirely.
 * `customDestination` is sent so an edit can switch between a listed and a manual
 * destination; an empty string clears the manual one.
 */
export function enquiryPayload(record: Enquiry): EnquiryPayload {
  return {
    type: enquiryType(record.type),
    name: record.name.trim(),
    phone: record.phone.trim(),
    email: record.email.trim(),
    destinationId: record.destinationId.trim(),
    customDestination: (record.customDestination ?? "").trim(),
    packageId: record.packageId.trim(),
    status: enquiryStatus(record.status),
    message: record.message.trim(),
    fields: record.fields
      .map((field) => ({ label: field.label.trim(), value: field.value.trim() }))
      .filter((field) => field.label.length > 0),
    notes: record.notes
      .map((note) => ({ id: note.id.trim(), text: note.text.trim(), at: note.at.trim() }))
      .filter((note) => note.id.length > 0 && note.text.length > 0 && note.at.length > 0),
    followUpDate: record.followUpDate.trim(),
  };
}

// ---------------------------------------------------------------------------
// Form settings
// ---------------------------------------------------------------------------

function toFormField(field: ApiFormField): FormField {
  return {
    key: field.key,
    label: field.label,
    kind: field.kind,
    placeholder: field.placeholder,
    help: field.help,
    required: field.required,
    options: [...field.options],
  };
}

/** Maps a backend form setting document onto the CRM view model. */
export function toFormSetting(api: ApiFormSetting): FormSetting {
  return {
    id: api.id,
    name: api.name,
    usedOn: api.usedOn,
    heading: api.heading,
    description: api.description,
    fields: api.fields.map(toFormField),
    submitLabel: api.submitLabel,
    successMessage: api.successMessage,
    popupEnabled: api.popupEnabled,
    popupHeading: api.popupHeading,
    popupDescription: api.popupDescription,
    // Documents written before `active` existed are published forms.
    active: api.active !== false,
  };
}

/** Builds the create/update body; `id` becomes the Firestore document ID. */
export function formSettingPayload(record: FormSetting): FormSettingPayload {
  return {
    id: record.id.trim(),
    name: record.name.trim(),
    usedOn: record.usedOn.trim(),
    heading: record.heading.trim(),
    description: record.description.trim(),
    fields: record.fields.map((field) => ({
      key: field.key.trim(),
      label: field.label.trim(),
      kind: field.kind,
      placeholder: field.placeholder.trim(),
      help: field.help.trim(),
      required: field.required,
      options: field.options.map((option) => option.trim()).filter((option) => option.length > 0),
    })),
    submitLabel: record.submitLabel.trim(),
    successMessage: record.successMessage.trim(),
    popupEnabled: record.popupEnabled,
    popupHeading: record.popupHeading.trim(),
    popupDescription: record.popupDescription.trim(),
    active: record.active !== false,
  };
}

export function formSettingUpdatePayload(record: FormSetting): FormSettingUpdatePayload {
  const { id: _id, ...payload } = formSettingPayload(record);
  return payload;
}

// ---------------------------------------------------------------------------
// General settings
// ---------------------------------------------------------------------------

/**
 * Maps the backend `settings/general` document onto the CRM view model. The SEO
 * image is stored as a media key and resolved to its R2 URL here.
 */
export function toSettings(api: ApiSettings): Settings {
  return {
    business: {
      name: api.business.name,
      tagline: api.business.tagline,
      phone: api.business.phone,
      otherPhones: api.business.otherPhones,
      email: api.business.email,
      address: api.business.address,
      whatsapp: api.business.whatsapp,
      website: api.business.website,
    },
    social: {
      instagram: api.social.instagram,
      facebook: api.social.facebook,
      youtube: api.social.youtube,
      other: api.social.other.map((link) => ({ label: link.label, url: link.url })),
    },
    seo: {
      title: api.seo.title,
      description: api.seo.description,
      image: mediaKeyToUrl(api.seo.image),
    },
    website: {
      headerCtaLabel: api.website.headerCtaLabel,
      headerCtaLink: api.website.headerCtaLink,
      headerPhone: api.website.headerPhone,
      footerDescription: api.website.footerDescription,
      footerCopyright: api.website.footerCopyright,
      services: [...api.website.services],
      popupEnabled: api.website.popupEnabled,
      popupDelaySeconds: api.website.popupDelaySeconds,
      popupHeading: api.website.popupHeading,
      popupDescription: api.website.popupDescription,
    },
  };
}

/**
 * Builds the `PATCH /crm/settings` body. Every group is sent trimmed, the SEO
 * image goes back as its media key (never the R2 URL), and completely blank
 * social links are dropped so empty editor rows aren't rejected by the API.
 */
export function settingsPayload(settings: Settings): SettingsPayload {
  return {
    business: {
      name: settings.business.name.trim(),
      tagline: settings.business.tagline.trim(),
      phone: settings.business.phone.trim(),
      otherPhones: settings.business.otherPhones.trim(),
      email: settings.business.email.trim(),
      address: settings.business.address.trim(),
      whatsapp: settings.business.whatsapp.trim(),
      website: settings.business.website.trim(),
    },
    social: {
      instagram: settings.social.instagram.trim(),
      facebook: settings.social.facebook.trim(),
      youtube: settings.social.youtube.trim(),
      other: settings.social.other
        .map((link) => ({ label: link.label.trim(), url: link.url.trim() }))
        .filter((link) => link.label.length > 0 || link.url.length > 0),
    },
    seo: {
      title: settings.seo.title.trim(),
      description: settings.seo.description.trim(),
      image: mediaUrlToKey(settings.seo.image),
    },
    website: {
      headerCtaLabel: settings.website.headerCtaLabel.trim(),
      headerCtaLink: settings.website.headerCtaLink.trim(),
      headerPhone: settings.website.headerPhone.trim(),
      footerDescription: settings.website.footerDescription.trim(),
      footerCopyright: settings.website.footerCopyright.trim(),
      services: settings.website.services
        .map((service) => service.trim())
        .filter((service) => service.length > 0),
      popupEnabled: settings.website.popupEnabled,
      popupDelaySeconds: settings.website.popupDelaySeconds,
      popupHeading: settings.website.popupHeading.trim(),
      popupDescription: settings.website.popupDescription.trim(),
    },
  };
}

// ---------------------------------------------------------------------------
// Reviews
// ---------------------------------------------------------------------------

function reviewStatus(value: string): ReviewStatus {
  return (REVIEW_STATUSES as readonly string[]).includes(value)
    ? (value as ReviewStatus)
    : "pending";
}

/**
 * Maps a backend review document onto the CRM view model. Photos are stored as
 * media keys and resolved to R2 URLs here; keys missing from the media library
 * are dropped rather than rendered as broken images.
 */
export function toReview(api: ApiReview): Review {
  return {
    id: api.id,
    name: api.name,
    rating: api.rating,
    title: api.title,
    text: api.text,
    destinationId: api.destinationId,
    customDestination: api.customDestination ?? "",
    images: api.images.map((key) => mediaKeyToUrl(key)).filter((url) => url.length > 0),
    createdAt: api.createdAt,
    status: reviewStatus(api.status),
    featured: api.featured,
  };
}

/**
 * Builds the create/update body. Photos go back as media keys, so URLs that
 * can't be matched to the media library are dropped, and server-owned fields
 * (`id`, `createdAt`, `updatedAt`) are left out entirely.
 */
export function reviewPayload(record: Review): ReviewPayload {
  const rating = Math.round(record.rating);
  return {
    name: record.name.trim(),
    rating: Math.min(5, Math.max(1, rating)),
    title: record.title.trim(),
    text: record.text.trim(),
    destinationId: record.destinationId.trim(),
    customDestination: (record.customDestination ?? "").trim(),
    images: record.images.map((url) => mediaUrlToKey(url)).filter((key) => key.length > 0),
    status: reviewStatus(record.status),
    featured: record.featured,
  };
}

/**
 * Builds the update body. Photos are only sent when the editor changed them: a
 * media key that didn't resolve through the media library is dropped from the view
 * model, so an ordinary text edit must not send `images` back and delete those keys.
 */
export function reviewUpdatePayload(
  record: Review,
  options: { includeImages?: boolean } = {},
): ReviewUpdatePayload {
  const { images, ...payload } = reviewPayload(record);
  return options.includeImages ? { ...payload, images } : payload;
}

// ---------------------------------------------------------------------------
// Sales
// ---------------------------------------------------------------------------

function salePaymentStatus(value: string): PaymentStatus {
  return value === "Paid" || value === "Partially Paid" ? value : "Pending";
}

/**
 * Maps a backend sale document onto the CRM view model. The API stores only the
 * package slug, so `packageName` starts as that slug and is replaced with the
 * readable title by `withSaleLabels` once the catalogs are loaded.
 */
export function toSale(api: ApiSale): SaleRecord {
  return {
    id: api.id,
    customerName: api.customerName,
    phone: api.phone,
    packageId: api.packageId,
    packageName: api.packageId,
    destination: "",
    travelDate: api.travelDate,
    travellers: api.travellers,
    saleAmount: api.saleAmount,
    advanceAmount: api.advanceAmount,
    remainingAmount: api.remainingAmount,
    saleDate: api.saleDate,
    source: api.source,
    notes: api.notes,
    paymentStatus: salePaymentStatus(api.paymentStatus),
  };
}

/**
 * Replaces the stored package slug with the package title and its destination
 * name from the CRM catalogs, so renaming a package or destination updates every
 * sale row. A slug that is no longer in the catalog is shown as-is rather than
 * blanking out the sale.
 */
export function withSaleLabels(
  sales: SaleRecord[],
  packages: TravelPackage[],
  destinations: Destination[],
): SaleRecord[] {
  return withPackageLabels(sales, packages, destinations);
}

/**
 * Shared by sales and confirmed clients: both store the package slug only, so the
 * readable package title and destination name are resolved from the catalogs here.
 */
function withPackageLabels<
  T extends { packageId?: string; packageName: string; destination: string },
>(rows: T[], packages: TravelPackage[], destinations: Destination[]): T[] {
  const packageById = new Map<string, TravelPackage>();
  for (const pkg of packages) {
    packageById.set(pkg.id, pkg);
    if (pkg.slug) packageById.set(pkg.slug, pkg);
  }
  const destinationNameById = new Map<string, string>();
  for (const destination of destinations) {
    destinationNameById.set(destination.id, destination.name);
    if (destination.slug) destinationNameById.set(destination.slug, destination.name);
  }
  return rows.map((row) => {
    const packageId = row.packageId ?? "";
    if (!packageId) return row;
    const pkg = packageById.get(packageId);
    if (!pkg) return { ...row, packageName: packageId, destination: "" };
    return {
      ...row,
      packageName: pkg.title || packageId,
      destination: destinationNameById.get(pkg.destinationId) ?? pkg.destinationId,
    };
  });
}

/**
 * Builds the create/update body. Server-owned fields (`id`, timestamps) and the
 * derived balance (`remainingAmount`, `paymentStatus`) are left out entirely:
 * the API recomputes the balance from the two amounts on every write.
 */
export function salePayload(record: SaleRecord): SalePayload {
  return {
    customerName: record.customerName.trim(),
    phone: record.phone.trim(),
    packageId: (record.packageId ?? "").trim(),
    travelDate: record.travelDate.trim(),
    travellers: Math.trunc(Number(record.travellers) || 0),
    saleAmount: Math.trunc(Number(record.saleAmount) || 0),
    advanceAmount: Math.trunc(Number(record.advanceAmount) || 0),
    saleDate: record.saleDate.trim(),
    source: record.source.trim(),
    notes: record.notes.trim(),
  };
}

/** Update body: the same editable fields; the API validates them against the stored sale. */
export function saleUpdatePayload(record: SaleRecord): SaleUpdatePayload {
  return salePayload(record);
}

// ---------------------------------------------------------------------------
// Payments
// ---------------------------------------------------------------------------

const DEFAULT_PAYMENT_METHOD = "Bank transfer";

/** Normalises a stored method to one the API accepts, falling back to the default. */
function paymentMethod(value: string): string {
  return (PAYMENT_METHODS as readonly string[]).includes(value) ? value : DEFAULT_PAYMENT_METHOD;
}

/**
 * Maps a backend payment document onto the CRM receipt model. The API stores
 * only `saleId`, so customer and package labels come from the sale row
 * (`derivePaymentRows`).
 */
export function toPayment(api: ApiPayment): PaymentReceipt {
  return {
    id: api.id,
    saleId: api.saleId,
    amount: api.amount,
    method: paymentMethod(api.method),
    paymentDate: api.paymentDate,
    reference: api.reference ?? "",
    notes: api.notes ?? "",
  };
}

/**
 * Builds the create/update body. Server-owned fields (`id`, timestamps) and the
 * derived booking balance (`remainingAmount`, `status`, `history`, ...) are left
 * out entirely: the API stores one receipt and recomputes balances on read.
 */
export function paymentPayload(draft: PaymentPayload): PaymentPayload {
  return {
    saleId: draft.saleId.trim(),
    amount: Math.trunc(Number(draft.amount) || 0),
    method: paymentMethod(draft.method),
    paymentDate: draft.paymentDate.trim(),
    reference: draft.reference.trim(),
    notes: draft.notes.trim(),
  };
}

/** Update body: the same editable fields; the API validates them against the stored sale. */
export function paymentUpdatePayload(draft: PaymentPayload): PaymentUpdatePayload {
  return paymentPayload(draft);
}

/**
 * Balance of one booking once its recorded receipts are counted. The sale's
 * advance plus every receipt is money received; whatever the sale total still
 * owes is the outstanding balance. Mirrors the backend rule
 * `max(0, saleAmount - advanceAmount - recordedPayments)`.
 */
export function paymentBalance(
  sale: Pick<SaleRecord, "saleAmount" | "advanceAmount">,
  receipts: { amount: number }[],
): Pick<PaymentRecord, "amountPaid" | "remainingAmount" | "status"> {
  const saleAmount = Math.max(0, Math.trunc(Number(sale.saleAmount) || 0));
  const advanceAmount = Math.max(0, Math.trunc(Number(sale.advanceAmount) || 0));
  const recorded = receipts.reduce(
    (total, receipt) => total + Math.max(0, Math.trunc(Number(receipt.amount) || 0)),
    0,
  );
  const amountPaid = advanceAmount + recorded;
  const remainingAmount = Math.max(0, saleAmount - amountPaid);
  const status: PaymentStatus =
    remainingAmount === 0 ? "Paid" : amountPaid > 0 ? "Partially Paid" : "Pending";
  return { amountPaid, remainingAmount, status };
}

/** Newest receipt first by payment date; ties break on the generated receipt id. */
function receiptOrder(a: PaymentReceipt, b: PaymentReceipt): number {
  return b.paymentDate.localeCompare(a.paymentDate) || b.id.localeCompare(a.id);
}

/**
 * Builds one Payments row per booking that has recorded receipts. The row keeps
 * the CRM `PaymentRecord` shape: money received (advance plus receipts) and the
 * outstanding balance are derived here, `history` is the booking's receipts
 * newest first, and the latest receipt supplies the date, method and reference.
 * Bookings without receipts stay on the Sales page, and receipts pointing at a
 * sale that no longer exists are skipped (the API blocks deleting such a sale).
 */
export function derivePaymentRows(
  sales: SaleRecord[],
  receipts: PaymentReceipt[],
): PaymentRecord[] {
  const bySale = new Map<string, PaymentReceipt[]>();
  for (const receipt of receipts) {
    const list = bySale.get(receipt.saleId);
    if (list) list.push(receipt);
    else bySale.set(receipt.saleId, [receipt]);
  }
  const rows: PaymentRecord[] = [];
  for (const sale of sales) {
    const own = bySale.get(sale.id);
    if (!own || own.length === 0) continue;
    const ordered = [...own].sort(receiptOrder);
    const latest = ordered[0]!;
    const balance = paymentBalance(sale, ordered);
    rows.push({
      id: sale.id,
      customerName: sale.customerName,
      phone: sale.phone,
      packageName: sale.packageName,
      totalAmount: Math.max(0, Math.trunc(Number(sale.saleAmount) || 0)),
      amountPaid: balance.amountPaid,
      remainingAmount: balance.remainingAmount,
      status: balance.status,
      paymentDate: latest.paymentDate,
      method: latest.method,
      reference: latest.reference,
      notes: latest.notes,
      history: ordered.map((receipt) => ({
        id: receipt.id,
        amount: receipt.amount,
        date: receipt.paymentDate,
        method: receipt.method,
        reference: receipt.reference,
        notes: receipt.notes,
      })),
    });
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Confirmed clients
// ---------------------------------------------------------------------------

/**
 * Maps a backend confirmed-client document onto the CRM view model. The API stores
 * only the package slug, so `packageName` starts as that slug and is replaced with
 * the readable title by `withConfirmedClientLabels` once the catalogs are loaded.
 */
export function toConfirmedClient(api: ApiConfirmedClient): ConfirmedClient {
  return {
    id: api.id,
    fullName: api.fullName,
    phone: api.phone,
    email: api.email,
    address: api.address,
    travellers: api.travellers,
    emergencyContact: api.emergencyContact,
    packageId: api.packageId,
    packageName: api.packageId,
    destination: "",
    departureCity: api.departureCity,
    startDate: api.startDate,
    endDate: api.endDate,
    days: api.days,
    nights: api.nights,
    hotel: api.hotel,
    transport: api.transport,
    pickup: api.pickup,
    inclusions: api.inclusions,
    exclusions: api.exclusions,
    specialInstructions: api.specialInstructions,
    notes: api.notes,
    totalAmount: api.totalAmount,
    advanceReceived: api.advanceReceived,
    remainingAmount: api.remainingAmount,
    paymentStatus: salePaymentStatus(api.paymentStatus),
    documents: (api.documents ?? []).map((document) => ({
      id: document.id,
      name: document.name,
      kind: document.kind,
    })),
  };
}

/**
 * Replaces the stored package slug with the package title and its destination
 * name, exactly as `withSaleLabels` does for sales. A slug that is no longer in
 * the catalog is shown as-is rather than blanking out the booking.
 */
export function withConfirmedClientLabels(
  clients: ConfirmedClient[],
  packages: TravelPackage[],
  destinations: Destination[],
): ConfirmedClient[] {
  return withPackageLabels(clients, packages, destinations);
}

/**
 * Builds the create/update body. Server-owned fields (`id`, timestamps and the
 * `packageName`/`destination` labels) and the derived balance (`remainingAmount`,
 * `paymentStatus`) are left out entirely: the API recomputes the balance from the
 * two amounts on every write.
 */
export function confirmedClientPayload(record: ConfirmedClient): ConfirmedClientPayload {
  return {
    fullName: record.fullName.trim(),
    phone: record.phone.trim(),
    email: record.email.trim(),
    address: record.address.trim(),
    travellers: Math.trunc(Number(record.travellers) || 0),
    emergencyContact: record.emergencyContact.trim(),
    packageId: (record.packageId ?? "").trim(),
    departureCity: record.departureCity.trim(),
    startDate: record.startDate.trim(),
    endDate: record.endDate.trim(),
    days: Math.trunc(Number(record.days) || 0),
    nights: Math.trunc(Number(record.nights) || 0),
    hotel: record.hotel.trim(),
    transport: record.transport.trim(),
    pickup: record.pickup.trim(),
    inclusions: record.inclusions.trim(),
    exclusions: record.exclusions.trim(),
    specialInstructions: record.specialInstructions.trim(),
    notes: record.notes.trim(),
    totalAmount: Math.trunc(Number(record.totalAmount) || 0),
    advanceReceived: Math.trunc(Number(record.advanceReceived) || 0),
    documents: record.documents.map((document) => ({
      id: document.id,
      name: document.name.trim(),
      kind: document.kind,
    })),
  };
}

/** PATCH merges the same editable fields, so the create body is reused for updates. */
export function confirmedClientUpdatePayload(
  record: ConfirmedClient,
): ConfirmedClientUpdatePayload {
  return confirmedClientPayload(record);
}

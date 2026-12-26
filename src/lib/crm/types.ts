// Data shapes mirror the public Dream Planet website so a shared backend can replace
// browser storage later without reshaping records.

export type PublishStatus = "published" | "draft";
export type Region = "domestic" | "international";

/**
 * Reference to an itinerary PDF stored in Cloudflare R2. The browser never holds
 * PDF bytes: only the media key is persisted (Firestore or demo store) and the
 * R2 URL is resolved from the media API for previews.
 */
export interface ItineraryPdf {
  /** Media key of the R2 media record that holds the PDF. */
  mediaKey: string;
  /** Original file name shown in the CRM. */
  name: string;
  /** R2 URL resolved from the media library; `""` when it isn't available. */
  url: string;
  contentType?: string;
  size?: number;
}

export interface Destination {
  id: string;
  slug: string;
  name: string;
  country: string;
  region: Region;
  mood: string;
  description: string;
  bestTime: string;
  image: string;
  status: PublishStatus;
  seoTitle: string;
  seoDescription: string;
  updatedAt: string;
  itinerary?: {
    day: number;
    title: string;
    description: string;
    activities: string;
    meals: string;
    accommodation: string;
    notes: string;
  }[];
  itineraryPdf?: ItineraryPdf | null;
}

export interface ItineraryDay {
  title: string;
  text: string;
}

export interface TravelPackage {
  id: string;
  slug: string;
  title: string;
  destinationId: string;
  category: string;
  summary: string;
  image: string;
  gallery: string[];
  price: number;
  priceNote: string;
  days: number;
  nights: number;
  popularity: number;
  signature: boolean;
  highlights: string[];
  itinerary: ItineraryDay[];
  inclusions: string[];
  exclusions: string[];
  info: string[];
  departureCityIds: string[];
  status: PublishStatus;
  visible: boolean;
  updatedAt: string;
}

export interface City {
  id: string;
  slug: string;
  name: string;
  code: string;
  landmark: string;
  image: string;
  active: boolean;
  updatedAt: string;
}

export interface ContentItem {
  title: string;
  text: string;
}

export type ContentField =
  | { key: string; label: string; type: "text" | "textarea" | "link" | "image"; value: string }
  | { key: string; label: string; type: "images" | "destinations" | "packages"; value: string[] }
  | {
      key: string;
      label: string;
      type: "items";
      itemLabels: string[];
      canAddRemove: boolean;
      value: ContentItem[];
    };

export interface ContentSection {
  id: string;
  name: string;
  kind: string;
  visible: boolean;
  fields: ContentField[];
}

export interface ContentPage {
  id: string;
  kind: "experience" | "page";
  name: string;
  path: string;
  seoTitle: string;
  seoDescription: string;
  sections: ContentSection[];
  updatedAt: string;
}

export type SeedPage = Omit<ContentPage, "updatedAt" | "kind" | "sections"> & {
  kind: string;
  sections: {
    id: string;
    name: string;
    kind: string;
    visible: boolean;
    fields: {
      key: string;
      label: string;
      type: string;
      value: string | string[] | ContentItem[];
      itemLabels?: string[];
      canAddRemove?: boolean;
    }[];
  }[];
};

export interface SeedForm {
  key: string;
  submit: string;
  fields: {
    key: string;
    label: string;
    kind: string;
    placeholder: string;
    help: string;
    required: boolean;
    options: string[];
  }[];
}

export const ENQUIRY_TYPES = [
  "Custom trip",
  "Package enquiry",
  "Contact",
  "Callback",
  "Corporate",
  "Honeymoon",
  "Family",
  "Adventure",
  "Group",
  "Luxury",
] as const;
export type EnquiryType = (typeof ENQUIRY_TYPES)[number];

export const ENQUIRY_STATUSES = ["New", "Contacted", "Follow-up", "Converted", "Closed"] as const;
export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number];

export interface EnquiryNote {
  id: string;
  text: string;
  at: string;
}

export interface Enquiry {
  id: string;
  /** True for the built-in demonstration records; never a real customer submission. */
  sample: boolean;
  type: EnquiryType;
  name: string;
  phone: string;
  email: string;
  /** Listed destination slug/id; empty when the visitor typed a custom destination. */
  destinationId: string;
  /** Manually entered destination; never a listed destination slug or id. */
  customDestination: string;
  packageId: string;
  /** Captured by the public Website; preserved across CRM edits. */
  departureCityId: string;
  submittedAt: string;
  status: EnquiryStatus;
  /** Submitted form fields, labelled as on the website form for this enquiry type. */
  fields: { label: string; value: string }[];
  message: string;
  notes: EnquiryNote[];
  followUpDate: string;
}

export const REVIEW_STATUSES = ["pending", "published", "rejected"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export interface Review {
  id: string;
  name: string;
  rating: number;
  title: string;
  text: string;
  /** Listed destination slug; empty when the traveller entered a custom destination. */
  destinationId: string;
  /** Manually entered destination; never a listed destination slug or id. */
  customDestination: string;
  images: string[];
  createdAt: string;
  status: ReviewStatus;
  featured: boolean;
}

export interface FormField {
  key: string;
  label: string;
  kind: string;
  placeholder: string;
  help: string;
  required: boolean;
  options: string[];
}

export interface FormSetting {
  id: string;
  name: string;
  usedOn: string;
  heading: string;
  description: string;
  fields: FormField[];
  submitLabel: string;
  successMessage: string;
  popupEnabled: boolean;
  popupHeading: string;
  popupDescription: string;
  /** Active forms are published on the public Website and accept public submissions. */
  active: boolean;
}

export interface Settings {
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
    other: { label: string; url: string }[];
  };
  seo: { title: string; description: string; image: string };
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

export type PaymentStatus = "Pending" | "Partially Paid" | "Paid" | "Overdue" | "Refunded";

/**
 * Payment methods offered by the CRM. The stored value is the same label the
 * editor shows, so receipts never need translating between layers (mirrors
 * backend `PAYMENT_METHODS`).
 */
export const PAYMENT_METHODS = ["Bank transfer", "UPI", "Cash", "Card", "Cheque"] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export interface SaleRecord {
  id: string;
  customerName: string;
  phone: string;
  /** Package slug stored by the API; demo records only carry `packageName`. */
  packageId?: string;
  packageName: string;
  destination: string;
  travelDate: string;
  travellers: number;
  saleAmount: number;
  advanceAmount: number;
  remainingAmount: number;
  saleDate: string;
  source: string;
  notes: string;
  paymentStatus: PaymentStatus;
}

export interface PaymentRecord {
  id: string;
  customerName: string;
  phone: string;
  packageName: string;
  totalAmount: number;
  amountPaid: number;
  remainingAmount: number;
  paymentDate: string;
  method: string;
  reference: string;
  status: PaymentStatus;
  notes: string;
  history: {
    id: string;
    amount: number;
    date: string;
    method: string;
    reference: string;
    /** Present on receipts recorded through the Payments module; demo seed rows omit it. */
    notes?: string;
  }[];
}

/**
 * One recorded receipt from the Payments API: how much money was received, when,
 * how, and against which sale. Booking balances are derived from the sale plus
 * its receipts, never stored on the receipt.
 */
export interface PaymentReceipt {
  id: string;
  saleId: string;
  amount: number;
  method: string;
  paymentDate: string;
  reference: string;
  notes: string;
}

export interface ConfirmedClient {
  id: string;
  fullName: string;
  phone: string;
  email: string;
  address: string;
  travellers: number;
  emergencyContact: string;
  /** Package slug stored by the API; demo records may only carry `packageName`. */
  packageId?: string;
  packageName: string;
  destination: string;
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
  remainingAmount: number;
  paymentStatus: PaymentStatus;
  documents: { id: string; name: string; kind: string }[];
}

export interface Db {
  version: 1;
  destinations: Destination[];
  packages: TravelPackage[];
  cities: City[];
  enquiries: Enquiry[];
  reviews: Review[];
  forms: FormSetting[];
  settings: Settings;
  sales: SaleRecord[];
  payments: PaymentRecord[];
  confirmedClients: ConfirmedClient[];
}

export const PACKAGE_CATEGORIES = [
  "Corporate",
  "Honeymoon",
  "Family",
  "Adventure",
  "Group",
  "Luxury",
  "Spiritual",
] as const;

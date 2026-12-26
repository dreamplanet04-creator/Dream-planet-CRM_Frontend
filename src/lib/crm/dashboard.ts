import { useMemo } from "react";

import {
  useConfirmedClientsCatalog,
  useDestinationsCatalog,
  useEnquiriesCatalog,
  usePackagesCatalog,
  usePaymentsCatalog,
  useReviewsCatalog,
  useSalesCatalog,
} from "./catalog";
import { ENQUIRY_STATUSES } from "./types";
import type {
  ConfirmedClient,
  Destination,
  Enquiry,
  EnquiryStatus,
  PaymentRecord,
  Review,
  SaleRecord,
  TravelPackage,
} from "./types";

/**
 * View model for the CRM dashboard.
 *
 * Every figure is derived from the shared catalog hooks, so the dashboard reads
 * the Dream Planet API when Firebase is configured, keeps reading the local
 * demo store otherwise, and refreshes by itself as soon as a mutation made on
 * another screen lands in a catalog. API failures are surfaced (never hidden
 * behind demo data).
 */
export interface DashboardSummary {
  totalDestinations: number;
  publishedDestinations: number;
  totalPackages: number;
  signaturePackages: number;
  publishedPackages: number;
  draftPackages: number;
  totalEnquiries: number;
  newEnquiries: number;
  pendingReviews: number;
  totalSales: number;
  pendingPayments: number;
  confirmedClients: number;
  statusBreakdown: { status: EnquiryStatus; count: number; pct: number }[];
  recentEnquiries: Enquiry[];
  recentReviews: Review[];
  popularPackages: TravelPackage[];
  popularDestinations: { destination: Destination; packages: number; enquiries: number }[];
  destinationNames: Record<string, string>;
}

/** The raw catalog rows the dashboard is built from. */
export interface DashboardSources {
  destinations: Destination[];
  packages: TravelPackage[];
  enquiries: Enquiry[];
  reviews: Review[];
  sales: SaleRecord[];
  payments: PaymentRecord[];
  confirmedClients: ConfirmedClient[];
}

/** Pure derivation of the dashboard figures, kept separate so it can be unit tested. */
export function buildDashboardSummary({
  destinations,
  packages,
  enquiries,
  reviews,
  sales,
  payments,
  confirmedClients,
}: DashboardSources): DashboardSummary {
  const totalEnquiries = enquiries.length;
  const publishedPackages = packages.filter((p) => p.status === "published").length;
  return {
    totalDestinations: destinations.length,
    publishedDestinations: destinations.filter((d) => d.status === "published").length,
    totalPackages: packages.length,
    signaturePackages: packages.filter((p) => p.signature).length,
    publishedPackages,
    draftPackages: packages.length - publishedPackages,
    totalEnquiries,
    newEnquiries: enquiries.filter((e) => e.status === "New").length,
    pendingReviews: reviews.filter((r) => r.status === "pending").length,
    totalSales: sales.reduce((sum, sale) => sum + sale.saleAmount, 0),
    pendingPayments: payments.filter(
      (payment) => payment.status !== "Paid" && payment.status !== "Refunded",
    ).length,
    confirmedClients: confirmedClients.length,
    statusBreakdown: ENQUIRY_STATUSES.map((status) => {
      const count = enquiries.filter((e) => e.status === status).length;
      return { status, count, pct: totalEnquiries ? Math.round((count / totalEnquiries) * 100) : 0 };
    }),
    recentEnquiries: [...enquiries]
      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
      .slice(0, 6),
    recentReviews: [...reviews].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 4),
    popularPackages: [...packages].sort((a, b) => b.popularity - a.popularity).slice(0, 5),
    popularDestinations: destinations
      .map((destination) => ({
        destination,
        packages: packages.filter((p) => p.destinationId === destination.id).length,
        enquiries: enquiries.filter((e) => e.destinationId === destination.id).length,
      }))
      .sort((a, b) => b.enquiries - a.enquiries || b.packages - a.packages)
      .slice(0, 5),
    destinationNames: Object.fromEntries(destinations.map((d) => [d.id, d.name])),
  };
}

/**
 * Reads every catalog the dashboard summarises and adds one aggregated
 * loading/error/retry state. The catalogs are module-level singletons, so this
 * shares the same in-flight requests as the sidebar badges and list screens.
 */
export function useDashboardData() {
  const destinations = useDestinationsCatalog();
  const packages = usePackagesCatalog();
  const enquiries = useEnquiriesCatalog();
  const reviews = useReviewsCatalog();
  const sales = useSalesCatalog();
  const payments = usePaymentsCatalog();
  const clients = useConfirmedClientsCatalog();

  const loading =
    destinations.loading ||
    packages.loading ||
    enquiries.loading ||
    reviews.loading ||
    sales.loading ||
    payments.loading ||
    clients.loading;
  const error =
    destinations.error ??
    packages.error ??
    enquiries.error ??
    reviews.error ??
    sales.error ??
    payments.error ??
    clients.error ??
    null;
  const reload = () => {
    destinations.reload();
    packages.reload();
    enquiries.reload();
    reviews.reload();
    sales.reload();
    payments.reload();
    clients.reload();
  };
  const summary = useMemo(
    () =>
      buildDashboardSummary({
        destinations: destinations.items,
        packages: packages.items,
        enquiries: enquiries.items,
        reviews: reviews.items,
        sales: sales.items,
        payments: payments.items,
        confirmedClients: clients.items,
      }),
    [
      destinations.items,
      packages.items,
      enquiries.items,
      reviews.items,
      sales.items,
      payments.items,
      clients.items,
    ],
  );

  return { summary, loading, error, reload, usingApi: destinations.usingApi };
}

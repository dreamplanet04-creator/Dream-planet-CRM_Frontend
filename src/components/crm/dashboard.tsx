import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  CheckCircle2,
  Inbox,
  Map,
  MessageSquareWarning,
  Package,
  Plus,
  Sparkles,
  Star,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { CatalogErrorState, CatalogLoading } from "./catalog-status";
import { PageHeader, Panel, StatusBadge, Thumb, enquiryTone, reviewTone } from "./ui";
import { useDashboardData } from "@/lib/crm/dashboard";
import { formatDate, formatINR } from "@/lib/crm/format";

function Stat({
  label,
  value,
  note,
  icon,
  children,
}: {
  label: string;
  value: ReactNode;
  note: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="relative rounded-2xl border border-border bg-card p-5 shadow-card transition duration-200 hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-raised">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        <span className="flex size-10 items-center justify-center rounded-xl bg-accent text-primary">{icon}</span>
      </div>
      <p className="mt-3 font-display text-4xl font-medium tabular-nums tracking-tight">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{note}</p>
      {children}
    </div>
  );
}

const cover = "absolute inset-0 rounded-xl focus-visible:outline-2 focus-visible:outline-ring";

export function DashboardPage() {
  const { summary, loading, error, reload, usingApi } = useDashboardData();
  const {
    totalDestinations,
    publishedDestinations,
    totalPackages,
    signaturePackages,
    publishedPackages,
    draftPackages,
    totalEnquiries,
    newEnquiries,
    pendingReviews,
    totalSales,
    pendingPayments,
    confirmedClients,
    statusBreakdown,
    recentEnquiries,
    recentReviews,
    popularPackages,
    popularDestinations,
    destinationNames,
  } = summary;
  const maxEnq = Math.max(1, ...popularDestinations.map((x) => x.enquiries));
  const destName = (id: string) => destinationNames[id] ?? "—";

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description={
          usingApi
            ? "A snapshot of the website's travel content and customer activity, read live from the Dream Planet API."
            : "A snapshot of the website's travel content and customer activity, read from the sample records stored in this browser."
        }
      >
        <Button variant="outline" asChild>
          <Link to="/enquiries">
            <Inbox className="size-4" />
            View enquiries
          </Link>
        </Button>
        <Button asChild>
          <Link to="/packages/$id" params={{ id: "new" }}>
            <Plus className="size-4" />
            New package
          </Link>
        </Button>
      </PageHeader>

      {loading ? (
        <div className="rounded-xl border border-border bg-card shadow-card">
          <CatalogLoading label="the dashboard" />
        </div>
      ) : error ? (
        <div className="rounded-xl border border-border bg-card shadow-card">
          <CatalogErrorState
            title="Dashboard couldn't be loaded"
            message={error}
            onRetry={reload}
          />
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <Stat label="Total destinations" value={totalDestinations} note={`${publishedDestinations} published on the website`} icon={<Map className="size-4" />}>
              <Link to="/destinations" className={cover} aria-label="Open destinations" />
            </Stat>
            <Stat label="Total packages" value={totalPackages} note={`${signaturePackages} signature itineraries`} icon={<Package className="size-4" />}>
              <Link to="/packages" className={cover} aria-label="Open packages" />
            </Stat>
            <Stat label="Published packages" value={publishedPackages} note={`${draftPackages} in draft`} icon={<CheckCircle2 className="size-4" />}>
              <Link to="/packages" search={{ status: "published" }} className={cover} aria-label="Open published packages" />
            </Stat>
            <Stat label="Total enquiries" value={totalEnquiries} note="Every enquiry on record" icon={<Inbox className="size-4" />}>
              <Link to="/enquiries" className={cover} aria-label="Open enquiries" />
            </Stat>
            <Stat label="New enquiries" value={newEnquiries} note="Waiting for a first reply" icon={<Sparkles className="size-4" />}>
              <Link to="/enquiries" search={{ status: "New" }} className={cover} aria-label="Open new enquiries" />
            </Stat>
            <Stat label="Pending reviews" value={pendingReviews} note="Waiting for moderation" icon={<MessageSquareWarning className="size-4" />}>
              <Link to="/reviews" search={{ status: "pending" }} className={cover} aria-label="Open pending reviews" />
            </Stat>
            <Stat label="Total sales" value={formatINR(totalSales)} note="Total value of recorded sales" icon={<Package className="size-4" />}>
              <Link to="/sales" className={cover} aria-label="Open sales" />
            </Stat>
            <Stat label="Pending payments" value={pendingPayments} note="Payments requiring follow-up" icon={<MessageSquareWarning className="size-4" />}>
              <Link to="/payments" className={cover} aria-label="Open payments" />
            </Stat>
            <Stat label="Confirmed clients" value={confirmedClients} note="Confirmed tours in the CRM" icon={<Star className="size-4" />}>
              <Link to="/confirmed-clients" className={cover} aria-label="Open confirmed clients" />
            </Stat>
          </div>

          <div className="mt-6 grid gap-6 xl:grid-cols-3">
            <Panel
              title="Recent enquiries"
              description="Latest submissions across all website forms"
              className="xl:col-span-2"
              bodyClassName="p-0"
              action={
                <Link to="/enquiries" className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-primary hover:underline">
                  View all <ArrowRight className="size-3.5" />
                </Link>
              }
            >
              {recentEnquiries.length === 0 ? (
                <p className="px-5 py-10 text-center text-sm text-muted-foreground">No enquiries yet.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {recentEnquiries.map((e) => (
                    <li key={e.id}>
                      <Link
                        to="/enquiries"
                        search={{ view: e.id }}
                        className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-5 py-3 transition hover:bg-muted/50"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-foreground">
                            {e.name}
                            <span className="ml-2 font-normal text-muted-foreground">{e.id}</span>
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {e.type}
                            {e.destinationId ? ` · ${destName(e.destinationId)}` : ""} · {formatDate(e.submittedAt)}
                          </p>
                        </div>
                        <StatusBadge tone={enquiryTone(e.status)}>{e.status}</StatusBadge>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="Enquiry status" description="Where every enquiry stands">
              <ul className="space-y-3.5">
                {statusBreakdown.map(({ status, count, pct }) => (
                  <li key={status}>
                    <div className="mb-1.5 flex items-center justify-between text-sm">
                      <span className="font-medium text-foreground">{status}</span>
                      <span className="tabular-nums text-muted-foreground">
                        {count} · {pct}%
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%`, opacity: 0.45 + (count / Math.max(1, totalEnquiries)) * 1.5 }} />
                    </div>
                  </li>
                ))}
              </ul>
            </Panel>

            <Panel title="Popular packages" description="Ranked by the website's popularity score" bodyClassName="p-0">
              {popularPackages.length === 0 ? (
                <p className="px-5 py-10 text-center text-sm text-muted-foreground">No packages yet.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {popularPackages.map((p) => (
                    <li key={p.id}>
                      <Link to="/packages/$id" params={{ id: p.id }} className="flex items-center gap-3 px-5 py-3 transition hover:bg-muted/50">
                        <Thumb src={p.image} alt="" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold">{p.title}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {p.nights}N / {p.days}D · from {formatINR(p.price)}
                          </p>
                        </div>
                        <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">{p.popularity}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="Popular destinations" description="By enquiries received">
              {popularDestinations.length === 0 ? (
                <p className="px-5 py-10 text-center text-sm text-muted-foreground">No destinations yet.</p>
              ) : (
                <ul className="space-y-4">
                  {popularDestinations.map(({ destination: d, packages, enquiries }) => (
                    <li key={d.id} className="flex items-center gap-3">
                      <Thumb src={d.image} alt="" className="size-9" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2 text-sm">
                          <span className="truncate font-semibold">{d.name}</span>
                          <span className="shrink-0 text-xs text-muted-foreground">
                            {enquiries} enq · {packages} pkg
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                          <div className="h-full rounded-full bg-primary/70" style={{ width: `${(enquiries / maxEnq) * 100}%` }} />
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="Quick actions" description="Jump straight to common tasks">
              <div className="grid gap-2">
                {[
                  { label: "Add a destination", to: "/destinations" as const, search: { view: "new" }, icon: Map },
                  { label: "Moderate pending reviews", to: "/reviews" as const, search: { status: "pending" }, icon: Star },
                  { label: "Follow up on new enquiries", to: "/enquiries" as const, search: { status: "New" }, icon: Inbox },
                ].map((a) => (
                  <Link key={a.label} to={a.to} search={a.search} className="flex items-center gap-3 rounded-lg border border-border px-3 py-2.5 text-sm font-medium transition hover:border-primary/50 hover:bg-accent/50">
                    <a.icon className="size-4 text-primary" />
                    <span className="flex-1">{a.label}</span>
                    <ArrowRight className="size-4 text-muted-foreground" />
                  </Link>
                ))}
                <Link to="/packages/$id" params={{ id: "new" }} className="flex items-center gap-3 rounded-lg border border-border px-3 py-2.5 text-sm font-medium transition hover:border-primary/50 hover:bg-accent/50">
                  <Package className="size-4 text-primary" />
                  <span className="flex-1">Create a package</span>
                  <ArrowRight className="size-4 text-muted-foreground" />
                </Link>
              </div>
            </Panel>

            <Panel
              title="Recent reviews"
              description="Newest traveller stories from the website"
              className="xl:col-span-3"
              action={
                <Link to="/reviews" className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-primary hover:underline">
                  Moderate <ArrowRight className="size-3.5" />
                </Link>
              }
            >
              {recentReviews.length === 0 ? (
                <p className="px-5 py-10 text-center text-sm text-muted-foreground">No reviews yet.</p>
              ) : (
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                  {recentReviews.map((r) => (
                    <article key={r.id} className="rounded-lg border border-border p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-0.5 text-primary" aria-label={`${r.rating} out of 5`}>
                          {Array.from({ length: 5 }, (_, i) => (
                            <Star key={i} className={`size-3.5 ${i < r.rating ? "fill-current" : "opacity-25"}`} />
                          ))}
                        </span>
                        <StatusBadge tone={reviewTone(r.status)}>{r.status}</StatusBadge>
                      </div>
                      <p className="mt-3 line-clamp-1 text-sm font-semibold">{r.title}</p>
                      <p className="mt-1 line-clamp-3 text-sm text-muted-foreground">{r.text}</p>
                      <p className="mt-3 truncate text-xs text-muted-foreground">
                        {r.name} · {destName(r.destinationId)} · {formatDate(r.createdAt)}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}

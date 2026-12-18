import { Fragment, useEffect } from "react";
import {
  Link,
  Outlet,
  createFileRoute,
  redirect,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router";
import { Cloud, ExternalLink, FlaskConical, RotateCcw, TriangleAlert } from "lucide-react";

import { AppSidebar } from "@/components/crm/app-sidebar";
import { GlobalSearch } from "@/components/crm/global-search";
import { navGroups } from "@/components/crm/nav";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { isFirebaseAuthEnabled, useSession, waitForSession } from "@/lib/crm/auth";
import { resetDb, useDb, useStorageCorrupted } from "@/lib/crm/store";

export const Route = createFileRoute("/_crm")({
  // Sign-in and all data live in the browser (Firebase or local storage), so the CRM renders in the browser only.
  ssr: false,
  beforeLoad: async () => {
    // Waits for Firebase to restore the session (resolves immediately in demo mode).
    const session = await waitForSession();
    if (!session) throw redirect({ to: "/login" });
  },
  pendingComponent: ShellSkeleton,
  component: CrmLayout,
});

function ShellSkeleton() {
  return (
    <div className="flex min-h-screen bg-background" aria-busy="true" aria-label="Loading the CRM">
      <div className="hidden w-64 bg-sidebar md:block" />
      <div className="flex-1 space-y-6 p-8">
        <Skeleton className="h-9 w-64" />
        <div className="grid gap-4 sm:grid-cols-3">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
        <Skeleton className="h-80" />
      </div>
    </div>
  );
}

type NavTo = (typeof navGroups)[number]["items"][number]["to"];
const navItems: { to: NavTo; title: string }[] = navGroups.flatMap((g) =>
  g.items.map((i) => ({ to: i.to, title: i.title })),
);

function useCrumbs() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const db = useDb();
  const [section = "", detail] = pathname.split("/").filter(Boolean);
  const crumbs: { label: string; to?: NavTo }[] = [];
  const item = navItems.find((i) => i.to === `/${section}`);
  const sectionLabel = item?.title ?? "Dashboard";
  if (!detail || !item) return [{ label: sectionLabel }];
  crumbs.push({ label: sectionLabel, to: item.to });
  const label =
    section === "packages"
      ? detail === "new"
        ? "New package"
        : (db.packages.find((p) => p.id === detail)?.title ?? "Package")
      : detail;
  crumbs.push({ label });
  return crumbs;
}

function CrmLayout() {
  const crumbs = useCrumbs();
  const corrupted = useStorageCorrupted();
  const session = useSession();
  const navigate = useNavigate();
  const firebase = isFirebaseAuthEnabled();

  // Sends the user back to sign-in when the session ends while the CRM is open
  // (explicit sign-out, or a 401 the API client couldn't recover from).
  useEffect(() => {
    if (!session) void navigate({ to: "/login", replace: true });
  }, [session, navigate]);

  return (
    <TooltipProvider delayDuration={200}>
      <SidebarProvider>
        <div className="flex min-h-screen w-full bg-background">
          <AppSidebar />
          <SidebarInset className="min-w-0 bg-background">
            <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border/80 bg-background/90 px-3 backdrop-blur-xl sm:px-5">
              <SidebarTrigger className="shrink-0" />
              <Separator orientation="vertical" className="mr-1 h-5" />
              <Breadcrumb className="min-w-0 flex-1">
                <BreadcrumbList className="flex-nowrap">
                  <BreadcrumbItem className="hidden sm:inline-flex">
                    <span className="text-muted-foreground">Dream Planet</span>
                  </BreadcrumbItem>
                  <BreadcrumbSeparator className="hidden sm:block" />
                  {crumbs.map((c, i) => (
                    <Fragment key={`${c.label}-${i}`}>
                      {i > 0 ? <BreadcrumbSeparator /> : null}
                      <BreadcrumbItem className="min-w-0">
                        {c.to ? (
                          <BreadcrumbLink asChild>
                            <Link to={c.to}>{c.label}</Link>
                          </BreadcrumbLink>
                        ) : (
                          <BreadcrumbPage className="truncate font-semibold">{c.label}</BreadcrumbPage>
                        )}
                      </BreadcrumbItem>
                    </Fragment>
                  ))}
                </BreadcrumbList>
              </Breadcrumb>
              <GlobalSearch />
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="hidden shrink-0 cursor-default items-center gap-1.5 rounded-full border border-primary/30 bg-accent px-2.5 py-1 text-xs font-semibold text-accent-foreground sm:inline-flex">
                    {firebase ? <Cloud className="size-3.5" /> : <FlaskConical className="size-3.5" />}
                    {firebase ? "Live API" : "Frontend demo"}
                  </span>
                </TooltipTrigger>
                <TooltipContent className="max-w-64">
                  {firebase
                    ? "Destinations, packages and departure cities are saved to the Dream Planet API. Other CRM modules still use this browser's demo data."
                    : "Nothing here is connected to a server. Changes are saved in this browser only and don't affect the live website."}
                </TooltipContent>
              </Tooltip>
              <Button variant="ghost" size="icon" asChild className="shrink-0">
                <a
                  href="https://dream-planet-site.vercel.app/"
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Open the Dream Planet website"
                >
                  <ExternalLink className="size-4" />
                </a>
              </Button>
            </header>
            <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
              {corrupted ? <StorageError /> : <Outlet />}
            </main>
          </SidebarInset>
        </div>
      </SidebarProvider>
    </TooltipProvider>
  );
}

function StorageError() {
  return (
    <div className="mx-auto mt-16 max-w-md rounded-xl border border-border bg-card p-8 text-center shadow-card">
      <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
        <TriangleAlert className="size-6" />
      </div>
      <h1 className="mt-4 text-lg font-semibold">The saved demo data couldn't be read</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        The data stored in this browser is damaged or from an older version. Reset it to load the
        original website content again. Your earlier demo changes will be removed.
      </p>
      <Button className="mt-6" onClick={() => resetDb()}>
        <RotateCcw className="size-4" />
        Reset demo data
      </Button>
    </div>
  );
}

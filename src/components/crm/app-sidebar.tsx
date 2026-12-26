import { useState } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { Building2, ChevronsUpDown, LogOut } from "lucide-react";
import { toast } from "sonner";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { errorMessage } from "@/lib/crm/api-client";
import { isFirebaseAuthEnabled, signOut, useSession } from "@/lib/crm/auth";
import { useEnquiriesCatalog, useReviewsCatalog } from "@/lib/crm/catalog";
import { useMediaLibrary } from "@/lib/crm/media";

import { navGroups } from "./nav";
import { RemoteImage } from "./ui";

export function AppSidebar() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const { isMobile, setOpenMobile } = useSidebar();
  const enquiries = useEnquiriesCatalog();
  const reviews = useReviewsCatalog();
  const session = useSession();
  const live = isFirebaseAuthEnabled();
  const media = useMediaLibrary();
  const logoUrl = media.records.find((record) => record.key === "logo")?.url ?? "";
  const [signingOut, setSigningOut] = useState(false);

  const handleSignOut = () => {
    if (signingOut) return;
    setSigningOut(true);
    void (async () => {
      try {
        await signOut();
        await navigate({ to: "/login", replace: true });
      } catch (error) {
        toast.error("Couldn't sign out", { description: errorMessage(error) });
      } finally {
        setSigningOut(false);
      }
    })();
  };

  // Badge counts come from the shared catalogs, the same data the list screens
  // read: live API records when Firebase is configured, the demo store otherwise.
  // Both catalogs stay empty until their read settles, so a badge never shows a
  // stale or demo figure while the API is loading or after a failed request.
  const badges: Record<string, number> = {
    "/enquiries": enquiries.items.filter((e) => e.status === "New").length,
    "/reviews": reviews.items.filter((r) => r.status === "pending").length,
  };
  const initials = (session?.name ?? (live ? "Administrator" : "Demo Admin"))
    .split(" ")
    .map((w) => w[0] ?? "")
    .join("")
    .slice(0, 2);

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="px-3 py-4">
        <Link to="/dashboard" className="flex items-center gap-3 overflow-hidden">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-sidebar-accent">
            <RemoteImage
              src={logoUrl}
              alt=""
              className="size-6 object-contain"
              fallback={<Building2 className="size-5 text-sidebar-accent-foreground" aria-hidden />}
            />
          </span>
          <span className="min-w-0 group-data-[collapsible=icon]:hidden">
            <span className="block truncate text-[15px] font-bold leading-tight text-sidebar-accent-foreground">
              Dream Planet
            </span>
            <span className="block truncate text-[11px] font-medium uppercase tracking-[0.14em] text-sidebar-foreground/60">
              Website CRM
            </span>
          </span>
        </Link>
      </SidebarHeader>
      <SidebarContent>
        {navGroups.map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel className="text-[11px] uppercase tracking-[0.12em] text-sidebar-foreground/50">
              {group.label}
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => {
                  const active = pathname === item.to || pathname.startsWith(`${item.to}/`);
                  const count = badges[item.to] ?? 0;
                  return (
                    <SidebarMenuItem key={item.to}>
                      <SidebarMenuButton
                        asChild
                        isActive={active}
                        tooltip={item.title}
                        className="h-9 font-medium data-[active=true]:bg-sidebar-primary data-[active=true]:text-sidebar-primary-foreground data-[active=true]:hover:bg-sidebar-primary data-[active=true]:hover:text-sidebar-primary-foreground"
                      >
                        <Link
                          to={item.to}
                          onClick={() => {
                            if (isMobile) setOpenMobile(false);
                          }}
                        >
                          <item.icon className="size-4" />
                          <span>{item.title}</span>
                        </Link>
                      </SidebarMenuButton>
                      {count > 0 ? (
                        <SidebarMenuBadge className="rounded-full bg-sidebar-accent px-1.5 text-[11px] text-sidebar-accent-foreground peer-data-[active=true]/menu-button:bg-sidebar-primary-foreground/20 peer-data-[active=true]/menu-button:text-sidebar-primary-foreground">
                          {count}
                        </SidebarMenuBadge>
                      ) : null}
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border p-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex w-full items-center gap-3 overflow-hidden rounded-lg p-2 text-left transition hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:outline-sidebar-ring"
              aria-label="Account menu"
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sidebar-primary text-xs font-bold text-sidebar-primary-foreground">
                {initials}
              </span>
              <span className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
                <span className="block truncate text-sm font-semibold text-sidebar-accent-foreground">
                  {session?.name ?? (live ? "Administrator" : "Demo Administrator")}
                </span>
                <span className="block truncate text-xs text-sidebar-foreground/60">
                  {session?.email ?? ""}
                </span>
              </span>
              <ChevronsUpDown className="size-4 shrink-0 text-sidebar-foreground/60 group-data-[collapsible=icon]:hidden" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="w-60">
            <DropdownMenuLabel>
              <span className="block text-sm">{session?.name}</span>
              <span className="block text-xs font-normal text-muted-foreground">
                {session?.role} · {live ? "live API account" : "demo account"}
              </span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem disabled={signingOut} onSelect={handleSignOut}>
              <LogOut className="size-4" />
              {signingOut ? "Signing out…" : "Sign out"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

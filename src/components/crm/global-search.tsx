import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Inbox, Map, Package, PlaneTakeoff, Search } from "lucide-react";

import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  useCitiesCatalog,
  useDestinationsCatalog,
  useEnquiriesCatalog,
  usePackagesCatalog,
} from "@/lib/crm/catalog";

import { navGroups } from "./nav";

export function GlobalSearch() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-9 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm text-muted-foreground transition hover:border-input hover:text-foreground md:w-64"
        aria-label="Search the CRM"
      >
        <Search className="size-4" />
        <span className="hidden md:inline">Search the CRM…</span>
        <kbd className="ml-auto hidden rounded border border-border bg-muted px-1.5 text-[10px] font-semibold md:inline">
          Ctrl K
        </kbd>
      </button>
      <CommandDialog open={open} onOpenChange={setOpen}>
        <SearchResults onDone={() => setOpen(false)} />
      </CommandDialog>
    </>
  );
}

/**
 * The command list lives in its own component so the catalog reads behind it
 * (and, in API mode, their network requests) only start once the palette is
 * opened. The catalogs are shared with the list screens, so a record opened
 * here is already in memory there.
 */
function SearchResults({ onDone }: { onDone: () => void }) {
  const navigate = useNavigate();
  const packages = usePackagesCatalog();
  const destinations = useDestinationsCatalog();
  const cities = useCitiesCatalog();
  const enquiries = useEnquiriesCatalog();

  const go = (fn: () => unknown) => {
    onDone();
    void fn();
  };

  return (
    <>
      <CommandInput placeholder="Search pages, destinations, packages, enquiries…" />
      <CommandList>
        <CommandEmpty>No results found.</CommandEmpty>
        <CommandGroup heading="Go to">
          {navGroups.flatMap((g) =>
            g.items.map((item) => (
              <CommandItem
                key={item.to}
                value={`go ${item.title}`}
                onSelect={() => go(() => navigate({ to: item.to }))}
              >
                <item.icon className="size-4" />
                {item.title}
              </CommandItem>
            )),
          )}
        </CommandGroup>
        <CommandGroup heading="Packages">
          {packages.items.map((p) => (
            <CommandItem
              key={p.id}
              value={`package ${p.title} ${p.id}`}
              onSelect={() => go(() => navigate({ to: "/packages/$id", params: { id: p.id } }))}
            >
              <Package className="size-4" />
              {p.title}
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandGroup heading="Destinations">
          {destinations.items.map((d) => (
            <CommandItem
              key={d.id}
              value={`destination ${d.name} ${d.id}`}
              onSelect={() => go(() => navigate({ to: "/destinations", search: { q: d.name } }))}
            >
              <Map className="size-4" />
              {d.name}
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandGroup heading="Departure cities">
          {cities.items.map((c) => (
            <CommandItem
              key={c.id}
              value={`city ${c.name} ${c.code}`}
              onSelect={() => go(() => navigate({ to: "/departure-cities", search: { q: c.name } }))}
            >
              <PlaneTakeoff className="size-4" />
              {c.name} · {c.code}
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandGroup heading="Enquiries">
          {enquiries.items.map((e) => (
            <CommandItem
              key={e.id}
              value={`enquiry ${e.id} ${e.name} ${e.type}`}
              onSelect={() => go(() => navigate({ to: "/enquiries", search: { view: e.id } }))}
            >
              <Inbox className="size-4" />
              {e.id} · {e.name}
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </>
  );
}

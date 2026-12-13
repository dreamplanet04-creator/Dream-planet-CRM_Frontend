import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { FileText, Inbox, Map, Package, PlaneTakeoff, Search, Sparkles } from "lucide-react";

import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { useDb } from "@/lib/crm/store";

import { navGroups } from "./nav";

export function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const db = useDb();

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

  const go = (fn: () => unknown) => {
    setOpen(false);
    void fn();
  };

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
            {db.packages.map((p) => (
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
            {db.destinations.map((d) => (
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
            {db.cities.map((c) => (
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
          <CommandGroup heading="Website pages">
            {db.pages.map((p) => (
              <CommandItem
                key={p.id}
                value={`page ${p.name} ${p.id}`}
                onSelect={() =>
                  go(() =>
                    p.kind === "experience"
                      ? navigate({ to: "/experiences/$key", params: { key: p.id } })
                      : navigate({ to: "/website-content/$page", params: { page: p.id } }),
                  )
                }
              >
                {p.kind === "experience" ? <Sparkles className="size-4" /> : <FileText className="size-4" />}
                {p.name}
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandGroup heading="Enquiries">
            {db.enquiries.map((e) => (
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
      </CommandDialog>
    </>
  );
}

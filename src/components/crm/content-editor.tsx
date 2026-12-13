import { useMemo, useState } from "react";
import { ChevronDown, ExternalLink, Eye, EyeOff, Link2, Lock, Save, Undo2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { nowIso } from "@/lib/crm/format";
import { saveDb, useDb } from "@/lib/crm/store";
import type { ContentField, ContentPage, ContentSection } from "@/lib/crm/types";
import { cn } from "@/lib/utils";

import { CheckList, GalleryField, ImageField, PairListEditor } from "./editors";
import { Field, PageHeader, Panel, StatusBadge } from "./ui";

const WEBSITE = "https://dream-planet-site.vercel.app";

const kindLabel: Record<string, string> = {
  content: "Content",
  destinations: "Destinations",
  packages: "Packages",
  stories: "Traveller stories",
  faqs: "FAQs",
  cities: "Departure cities",
};

function FieldEditor({
  field,
  onChange,
}: {
  field: ContentField;
  onChange: (next: ContentField) => void;
}) {
  const db = useDb();
  const id = `f-${field.key}`;
  switch (field.type) {
    case "text":
      return (
        <Field label={field.label} htmlFor={id}>
          <Input id={id} value={field.value} onChange={(e) => onChange({ ...field, value: e.target.value })} />
        </Field>
      );
    case "textarea":
      return (
        <Field label={field.label} htmlFor={id}>
          <Textarea id={id} rows={3} value={field.value} onChange={(e) => onChange({ ...field, value: e.target.value })} />
        </Field>
      );
    case "link":
      return (
        <Field label={field.label} htmlFor={id} hint="A page path such as /plan, an anchor such as #enquiry, or a full address.">
          <div className="relative">
            <Link2 className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input id={id} className="pl-9" value={field.value} onChange={(e) => onChange({ ...field, value: e.target.value })} />
          </div>
        </Field>
      );
    case "image":
      return (
        <Field label={field.label}>
          <ImageField value={field.value} alt={field.label} onChange={(value) => onChange({ ...field, value })} />
        </Field>
      );
    case "images":
      return (
        <Field label={field.label}>
          <GalleryField value={field.value} onChange={(value) => onChange({ ...field, value })} />
        </Field>
      );
    case "destinations":
      return (
        <Field label={field.label} hint="Only destinations that exist in the CRM can be shown here.">
          <CheckList
            options={db.destinations.map((d) => ({ id: d.id, label: d.name, hint: d.country }))}
            value={field.value}
            onChange={(value) => onChange({ ...field, value })}
            columns="sm:grid-cols-2 lg:grid-cols-3"
          />
        </Field>
      );
    case "packages":
      return (
        <Field label={field.label} hint="Only packages that exist in the CRM can be shown here.">
          <CheckList
            options={db.packages.map((p) => ({ id: p.id, label: p.title, hint: p.category }))}
            value={field.value}
            onChange={(value) => onChange({ ...field, value })}
          />
        </Field>
      );
    case "items":
      return (
        <Field
          label={field.label}
          hint={
            field.canAddRemove
              ? undefined
              : "The number of cards is fixed by the website design. Edit their text only."
          }
        >
          <PairListEditor
            items={field.value}
            labels={field.itemLabels}
            noun={field.itemLabels[0]?.split(" ")[0] ?? "Item"}
            canAddRemove={field.canAddRemove}
            canReorder={field.canAddRemove}
            onChange={(value) => onChange({ ...field, value })}
          />
        </Field>
      );
  }
}

function SectionCard({
  section,
  index,
  open,
  onToggle,
  onChange,
}: {
  section: ContentSection;
  index: number;
  open: boolean;
  onToggle: () => void;
  onChange: (next: ContentSection) => void;
}) {
  return (
    <section
      className={cn(
        "rounded-xl border border-border bg-card shadow-card",
        !section.visible && "bg-muted/40",
      )}
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 sm:px-5">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="flex min-w-0 items-center gap-3 text-left"
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-xs font-bold tabular-nums text-accent-foreground">
            {String(index + 1).padStart(2, "0")}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-foreground">{section.name}</span>
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Lock className="size-3" aria-hidden />
              {kindLabel[section.kind] ?? "Content"} · fixed position
            </span>
          </span>
          <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
        </button>
        <label className="flex shrink-0 items-center gap-2 text-xs font-medium text-muted-foreground">
          {section.visible ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
          <span className="hidden sm:inline">{section.visible ? "Visible" : "Hidden"}</span>
          <Switch
            checked={section.visible}
            onCheckedChange={(visible) => onChange({ ...section, visible })}
            aria-label={`Show ${section.name} on the website`}
          />
        </label>
      </div>
      {open ? (
        <div className="space-y-5 border-t border-border px-4 py-5 sm:px-5">
          {section.kind === "stories" ? (
            <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
              Stories shown here come from published reviews. Manage them under Reviews.
            </p>
          ) : null}
          {section.kind === "cities" ? (
            <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
              City cards come from active departure cities. Manage them under Departure Cities.
            </p>
          ) : null}
          {section.fields.map((field) => (
            <FieldEditor
              key={field.key}
              field={field}
              onChange={(next) =>
                onChange({
                  ...section,
                  fields: section.fields.map((f) => (f.key === next.key ? next : f)),
                })
              }
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}

/** Edits the content and visibility of one website page. Section order and layout are fixed. */
export function ContentPageEditor({ page }: { page: ContentPage }) {
  const [draft, setDraft] = useState<ContentPage>(page);
  const [openIds, setOpenIds] = useState<string[]>(() => {
    const first = page.sections[0];
    return first ? [first.id] : [];
  });
  const [seoError, setSeoError] = useState<string | null>(null);
  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(page), [draft, page]);
  const hidden = draft.sections.filter((s) => !s.visible).length;

  const save = () => {
    if (!draft.seoTitle.trim()) {
      setSeoError("SEO title is required.");
      return;
    }
    setSeoError(null);
    const next = { ...draft, updatedAt: nowIso() };
    if (
      saveDb(
        (db) => ({ ...db, pages: db.pages.map((p) => (p.id === next.id ? next : p)) }),
        `${page.name} content saved`,
      )
    ) {
      setDraft(next);
    }
  };

  return (
    <div>
      <PageHeader
        title={page.name}
        description={`Edit the content and visibility of the ${page.name} page. Section order, layout and components are set by the website and can't be changed here.`}
      >
        <Button variant="outline" asChild>
          <a href={`${WEBSITE}${page.path}`} target="_blank" rel="noreferrer">
            <ExternalLink className="size-4" />
            View page
          </a>
        </Button>
        <Button variant="outline" disabled={!dirty} onClick={() => setDraft(page)}>
          <Undo2 className="size-4" />
          Discard
        </Button>
        <Button disabled={!dirty} onClick={save}>
          <Save className="size-4" />
          Save changes
        </Button>
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <StatusBadge tone="neutral">{draft.sections.length} fixed sections</StatusBadge>
        {hidden > 0 ? <StatusBadge tone="warning">{hidden} hidden</StatusBadge> : null}
        {dirty ? <StatusBadge tone="primary">Unsaved changes</StatusBadge> : null}
        <button
          type="button"
          className="ml-auto font-semibold text-primary hover:underline"
          onClick={() =>
            setOpenIds(openIds.length === draft.sections.length ? [] : draft.sections.map((s) => s.id))
          }
        >
          {openIds.length === draft.sections.length ? "Collapse all" : "Expand all"}
        </button>
      </div>

      <div className="space-y-3">
        {draft.sections.map((section, i) => (
          <SectionCard
            key={section.id}
            section={section}
            index={i}
            open={openIds.includes(section.id)}
            onToggle={() =>
              setOpenIds((ids) =>
                ids.includes(section.id) ? ids.filter((x) => x !== section.id) : [...ids, section.id],
              )
            }
            onChange={(next) =>
              setDraft((d) => ({
                ...d,
                sections: d.sections.map((s) => (s.id === next.id ? next : s)),
              }))
            }
          />
        ))}
      </div>

      <Panel title="Search engine listing" description="How this page appears in search results and link previews." className="mt-6">
        <div className="grid gap-4">
          <Field label="SEO title" htmlFor="seo-title" required error={seoError} hint={`${draft.seoTitle.length} characters · aim for under 60`}>
            <Input id="seo-title" value={draft.seoTitle} onChange={(e) => setDraft({ ...draft, seoTitle: e.target.value })} />
          </Field>
          <Field label="SEO description" htmlFor="seo-desc" hint={`${draft.seoDescription.length} characters · aim for under 160`}>
            <Textarea id="seo-desc" rows={3} value={draft.seoDescription} onChange={(e) => setDraft({ ...draft, seoDescription: e.target.value })} />
          </Field>
        </div>
      </Panel>
    </div>
  );
}

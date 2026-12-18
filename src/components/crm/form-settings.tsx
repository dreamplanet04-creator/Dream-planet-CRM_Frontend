import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { CatalogErrorState, CatalogLoading } from "./catalog-status";
import { ConfirmDialog, EmptyState, PageHeader, Panel, StatusBadge } from "./ui";
import { errorMessage, fieldErrors } from "@/lib/crm/api-client";
import { useFormSettingsCatalog } from "@/lib/crm/catalog";
import { createSeed } from "@/lib/crm/seed";
import type { FormField, FormSetting } from "@/lib/crm/types";

/** Form properties the API may report validation issues for on this page. */
const KNOWN_ERROR_PATHS = [
  "name",
  "usedOn",
  "heading",
  "description",
  "fields",
  "submitLabel",
  "successMessage",
  "popupEnabled",
  "popupHeading",
  "popupDescription",
  "active",
] as const;

function saveErrorMessage(error: unknown): string {
  const parsed = fieldErrors(error, KNOWN_ERROR_PATHS);
  return parsed.form ?? (Object.values(parsed.fields).join(" ") || errorMessage(error));
}

/**
 * Form Settings: edits the fixed fields and submission settings of each website
 * form. With Firebase configured, configurations are read from and saved to the
 * Dream Planet API (`/crm/form-settings`); the local demo store is only used when
 * Firebase isn't configured. API failures are shown with a retry, never hidden
 * behind demo data.
 */
export function FormSettingsPage() {
  const forms = useFormSettingsCatalog();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<FormSetting | null>(null);
  const [saving, setSaving] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [error, setError] = useState("");
  const [pendingSwitch, setPendingSwitch] = useState<string | null>(null);

  const selected =
    forms.items.find((form) => form.id === (selectedId ?? forms.items[0]?.id)) ?? null;
  const current = draft && draft.id === selected?.id ? draft : selected;
  const dirty =
    draft !== null &&
    selected !== null &&
    draft.id === selected.id &&
    JSON.stringify(draft) !== JSON.stringify(selected);

  const patch = (value: Partial<FormSetting>) => {
    if (!current) return;
    setError("");
    setDraft({ ...current, ...value });
  };

  const patchField = (key: string, value: Partial<FormField>) => {
    if (!current) return;
    setError("");
    setDraft({
      ...current,
      fields: current.fields.map((field) => (field.key === key ? { ...field, ...value } : field)),
    });
  };

  const selectForm = (id: string) => {
    if (id === selected?.id) return;
    if (dirty) {
      setPendingSwitch(id);
      return;
    }
    setDraft(null);
    setError("");
    setSelectedId(id);
  };

  const discardAndSwitch = () => {
    if (!pendingSwitch) return;
    setDraft(null);
    setError("");
    setSelectedId(pendingSwitch);
    setPendingSwitch(null);
  };

  const save = async () => {
    if (!current) return;
    setError("");
    setSaving(true);
    try {
      await forms.update(current);
      setDraft(null);
    } catch (caught) {
      // Keep the edited draft so nothing typed is lost when the API rejects it.
      setError(saveErrorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  const restore = async () => {
    setError("");
    setRestoring(true);
    try {
      await forms.restoreDefaults(createSeed().forms);
      setDraft(null);
    } catch (caught) {
      const message = errorMessage(caught);
      setError(`Couldn't restore the default forms. ${message}`);
      toast.error("Couldn't restore the default forms", { description: message });
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Form Settings"
        description="Configure the fixed fields and submission settings used by each website form."
      />
      {forms.loading ? (
        <div className="rounded-xl border border-border bg-card">
          <CatalogLoading label="form settings" />
        </div>
      ) : forms.error ? (
        <div className="rounded-xl border border-border bg-card">
          <CatalogErrorState
            title="Form settings couldn't be loaded"
            message={forms.error}
            onRetry={forms.reload}
          />
        </div>
      ) : forms.items.length === 0 ? (
        <div className="rounded-xl border border-border bg-card">
          <EmptyState
            icon={<SlidersHorizontal className="size-5" />}
            title="No form settings yet"
            description={
              forms.usingApi
                ? "No form configurations are stored in the API yet. Restore the defaults to create the standard Dream Planet enquiry forms."
                : "No forms exist in the demo data yet. Restore the defaults to recreate them."
            }
            action={
              <Button variant="outline" onClick={() => void restore()} disabled={restoring}>
                {restoring ? "Restoring…" : "Restore defaults"}
              </Button>
            }
          />
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
          <Panel title="Forms" bodyClassName="p-2">
            {forms.items.map((form) => (
              <button
                key={form.id}
                type="button"
                onClick={() => selectForm(form.id)}
                aria-current={selected?.id === form.id ? "true" : undefined}
                className={`mb-1 flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm ${
                  selected?.id === form.id ? "bg-primary text-primary-foreground" : "hover:bg-muted"
                }`}
              >
                <span className="truncate">{form.name}</span>
                {form.active === false ? (
                  <span className="shrink-0 text-xs opacity-80">Inactive</span>
                ) : null}
              </button>
            ))}
          </Panel>
          {current ? (
            <Panel
              title={current.name}
              description={current.usedOn}
              action={
                <StatusBadge tone={current.active === false ? "neutral" : "success"}>
                  {current.active === false ? "Inactive" : "Active"}
                </StatusBadge>
              }
            >
              <div className="grid gap-4 md:grid-cols-2">
                <label className="space-y-1 text-xs font-semibold">
                  Heading
                  <Input
                    value={current.heading}
                    onChange={(e) => patch({ heading: e.target.value })}
                  />
                </label>
                <label className="space-y-1 text-xs font-semibold">
                  Submit label
                  <Input
                    value={current.submitLabel}
                    onChange={(e) => patch({ submitLabel: e.target.value })}
                  />
                </label>
                <label className="space-y-1 text-xs font-semibold md:col-span-2">
                  Success message
                  <Input
                    value={current.successMessage}
                    onChange={(e) => patch({ successMessage: e.target.value })}
                  />
                </label>
                <label className="space-y-1 text-xs font-semibold md:col-span-2">
                  Description
                  <Input
                    value={current.description}
                    onChange={(e) => patch({ description: e.target.value })}
                  />
                </label>
                <label className="flex items-center gap-2 text-xs font-semibold md:col-span-2">
                  <input
                    type="checkbox"
                    checked={current.active !== false}
                    onChange={(e) => patch({ active: e.target.checked })}
                  />
                  Active on the website
                </label>
              </div>
              <div className="mt-5 overflow-hidden rounded-lg border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Field</TableHead>
                      <TableHead>Label</TableHead>
                      <TableHead>Placeholder</TableHead>
                      <TableHead>Required</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {current.fields.map((field) => (
                      <TableRow key={field.key}>
                        <TableCell>{field.key}</TableCell>
                        <TableCell>
                          <Input
                            aria-label={`${field.key} label`}
                            value={field.label}
                            onChange={(e) => patchField(field.key, { label: e.target.value })}
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            aria-label={`${field.key} placeholder`}
                            value={field.placeholder}
                            onChange={(e) => patchField(field.key, { placeholder: e.target.value })}
                          />
                        </TableCell>
                        <TableCell>
                          <input
                            type="checkbox"
                            aria-label={`${field.key} required`}
                            checked={field.required}
                            onChange={(e) => patchField(field.key, { required: e.target.checked })}
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              {error ? (
                <p role="alert" className="mt-3 text-sm font-medium text-destructive">
                  {error}
                </p>
              ) : null}
              <div className="mt-5 flex justify-end gap-2">
                <Button
                  variant="outline"
                  onClick={() => void restore()}
                  disabled={saving || restoring}
                >
                  {restoring ? "Restoring…" : "Restore defaults"}
                </Button>
                <Button onClick={() => void save()} disabled={saving || restoring || !dirty}>
                  {saving ? "Saving…" : "Save settings"}
                </Button>
              </div>
            </Panel>
          ) : null}
        </div>
      )}
      <ConfirmDialog
        open={pendingSwitch !== null}
        onOpenChange={(open) => !open && setPendingSwitch(null)}
        title="Discard unsaved changes?"
        description="This form has edits that haven't been saved. Switching forms will discard them."
        confirmLabel="Discard changes"
        onConfirm={discardAndSwitch}
      />
    </div>
  );
}

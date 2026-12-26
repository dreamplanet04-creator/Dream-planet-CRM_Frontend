import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { CatalogErrorState, CatalogLoading } from "./catalog-status";
import { ImageField } from "./editors";
import { ConfirmDialog, Field, PageHeader, StatusBadge } from "./ui";
import { errorMessage, fieldErrors } from "@/lib/crm/api-client";
import { useSettingsCatalog } from "@/lib/crm/catalog";
import { attachDemoR2Images, createSeed } from "@/lib/crm/seed";
import { saveDb } from "@/lib/crm/store";
import type { Settings } from "@/lib/crm/types";

/** Mirrors the API limits so the editor never builds an unsaveable list. */
const MAX_SOCIAL_LINKS = 10;
const MAX_SERVICES = 20;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^[0-9+().\-\s]+$/;
const LINK_PATTERN = /^(?:\/[^\s]*|https?:\/\/[^\s]+)$/i;

/** Settings paths the API may report validation issues for on this page. */
const KNOWN_ERROR_PATHS = [
  "business.name",
  "business.tagline",
  "business.phone",
  "business.otherPhones",
  "business.email",
  "business.address",
  "business.whatsapp",
  "business.website",
  "social.instagram",
  "social.facebook",
  "social.youtube",
  "social.other",
  "seo.title",
  "seo.description",
  "seo.image",
  "website.headerCtaLabel",
  "website.headerCtaLink",
  "website.headerPhone",
  "website.footerDescription",
  "website.footerCopyright",
  "website.services",
  "website.popupEnabled",
  "website.popupDelaySeconds",
  "website.popupHeading",
  "website.popupDescription",
] as const;

type FieldErrors = Record<string, string | null>;

function phoneError(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return "Business phone is required.";
  if (!PHONE_PATTERN.test(trimmed)) {
    return "Business phone can only contain digits, spaces and + - ( ).";
  }
  return trimmed.replace(/\D/g, "").length >= 6
    ? null
    : "Business phone must contain at least 6 digits.";
}

/** Required-field checks that mirror the API schema so obvious mistakes fail fast. */
function validate(settings: Settings): FieldErrors {
  const { business, website } = settings;
  const delay = website.popupDelaySeconds;
  const email = business.email.trim();
  const ctaLink = website.headerCtaLink.trim();
  return {
    "business.name": business.name.trim() ? null : "Business name is required.",
    "business.phone": phoneError(business.phone),
    "business.email": !email
      ? "Business email is required."
      : EMAIL_PATTERN.test(email)
        ? null
        : "Business email must be a valid email address.",
    "website.headerCtaLabel": website.headerCtaLabel.trim()
      ? null
      : "Header CTA label is required.",
    "website.headerCtaLink": !ctaLink
      ? "Header CTA link is required."
      : LINK_PATTERN.test(ctaLink)
        ? null
        : "Header CTA link must start with / or http(s)://.",
    "website.popupDelaySeconds":
      Number.isInteger(delay) && delay >= 0 && delay <= 120
        ? null
        : "Enter a whole number of seconds between 0 and 120.",
  };
}

/**
 * General Settings: edits the business, social, SEO and website settings stored
 * in the single `settings/general` document. With Firebase configured the page
 * reads from and saves to the Dream Planet API (`/crm/settings`); the local demo
 * store is only used when Firebase isn't configured. API failures are shown with
 * a retry, never hidden behind demo data.
 */
export function GeneralSettingsPage() {
  const catalog = useSettingsCatalog();
  const [draft, setDraft] = useState<Settings | null>(null);
  const [saving, setSaving] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});

  const saved = catalog.settings;
  const current = draft ?? saved;
  const dirty = draft !== null && saved !== null && JSON.stringify(draft) !== JSON.stringify(saved);
  const busy = saving || restoring;

  const update = (change: (prev: Settings) => Settings) => {
    if (!current) return;
    setDraft(change(current));
    setErrors({});
  };

  const patchBusiness = (patch: Partial<Settings["business"]>) =>
    update((prev) => ({ ...prev, business: { ...prev.business, ...patch } }));
  const patchSocial = (patch: Partial<Settings["social"]>) =>
    update((prev) => ({ ...prev, social: { ...prev.social, ...patch } }));
  const patchSeo = (patch: Partial<Settings["seo"]>) =>
    update((prev) => ({ ...prev, seo: { ...prev.seo, ...patch } }));
  const patchWebsite = (patch: Partial<Settings["website"]>) =>
    update((prev) => ({ ...prev, website: { ...prev.website, ...patch } }));

  const addSocialLink = () => {
    if (!current || current.social.other.length >= MAX_SOCIAL_LINKS) return;
    patchSocial({ other: [...current.social.other, { label: "", url: "" }] });
  };

  const updateSocialLink = (index: number, patch: { label?: string; url?: string }) =>
    update((prev) => ({
      ...prev,
      social: {
        ...prev.social,
        other: prev.social.other.map((link, i) => (i === index ? { ...link, ...patch } : link)),
      },
    }));

  const removeSocialLink = (index: number) =>
    update((prev) => ({
      ...prev,
      social: { ...prev.social, other: prev.social.other.filter((_, i) => i !== index) },
    }));

  const addService = () => {
    if (!current || current.website.services.length >= MAX_SERVICES) return;
    patchWebsite({ services: [...current.website.services, ""] });
  };

  const updateService = (index: number, value: string) =>
    update((prev) => ({
      ...prev,
      website: {
        ...prev.website,
        services: prev.website.services.map((service, i) => (i === index ? value : service)),
      },
    }));

  const removeService = (index: number) =>
    update((prev) => ({
      ...prev,
      website: { ...prev.website, services: prev.website.services.filter((_, i) => i !== index) },
    }));

  const save = async () => {
    if (!current || saving) return;
    const nextErrors = validate(current);
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;
    setSaving(true);
    try {
      await catalog.save(current);
      setDraft(null);
      setErrors({});
    } catch (caught) {
      // Keep the edited draft so nothing typed is lost when the API rejects it.
      const parsed = fieldErrors(caught, KNOWN_ERROR_PATHS);
      const hasFieldErrors = Object.values(parsed.fields).some(Boolean);
      setErrors({
        ...parsed.fields,
        form: parsed.form ?? (hasFieldErrors ? null : errorMessage(caught)),
      });
    } finally {
      setSaving(false);
    }
  };

  const restore = async () => {
    setErrors({});
    setRestoring(true);
    try {
      await catalog.restoreDefaults();
      setDraft(null);
    } catch (caught) {
      const message = errorMessage(caught);
      setErrors({ form: `Couldn't restore the default settings. ${message}` });
      toast.error("Couldn't restore the default settings", { description: message });
    } finally {
      setRestoring(false);
    }
  };

  const resetDemoData = () => {
    setResetOpen(false);
    setDraft(null);
    setErrors({});
    // The store strips the R2 URLs before writing to browser storage; the in-memory
    // copy keeps them so the page shows the same defaults as a fresh demo load.
    saveDb(() => attachDemoR2Images(createSeed()), "Demo data reset");
  };

  return (
    <div>
      <PageHeader
        title="General Settings"
        description="Manage business, website, social, popup, and SEO settings."
      >
        {dirty ? <StatusBadge tone="warning">Unsaved changes</StatusBadge> : null}
        <Button variant="outline" onClick={() => setRestoreOpen(true)} disabled={!current || busy}>
          Restore defaults
        </Button>
        <Button onClick={() => void save()} disabled={!current || busy || !dirty}>
          {saving ? "Saving…" : "Save settings"}
        </Button>
      </PageHeader>

      {catalog.loading ? (
        <div className="rounded-xl border border-border bg-card">
          <CatalogLoading label="general settings" />
        </div>
      ) : catalog.error ? (
        <div className="rounded-xl border border-border bg-card">
          <CatalogErrorState
            title="General settings couldn't be loaded"
            message={catalog.error}
            onRetry={catalog.reload}
          />
        </div>
      ) : current ? (
        <>
          {errors["form"] ? (
            <p
              role="alert"
              className="mb-5 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive"
            >
              {errors["form"]}
            </p>
          ) : null}
          <div className="grid gap-5 xl:grid-cols-2">
            <section className="rounded-xl border border-border bg-card p-5">
              <h2 className="font-semibold">Business information</h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <Field
                  label="Business name"
                  htmlFor="settings-business-name"
                  required
                  error={errors["business.name"]}
                >
                  <Input
                    id="settings-business-name"
                    value={current.business.name}
                    onChange={(e) => patchBusiness({ name: e.target.value })}
                  />
                </Field>
                <Field
                  label="Tagline"
                  htmlFor="settings-business-tagline"
                  error={errors["business.tagline"]}
                >
                  <Input
                    id="settings-business-tagline"
                    value={current.business.tagline}
                    onChange={(e) => patchBusiness({ tagline: e.target.value })}
                  />
                </Field>
                <Field
                  label="Phone"
                  htmlFor="settings-business-phone"
                  required
                  error={errors["business.phone"]}
                >
                  <Input
                    id="settings-business-phone"
                    value={current.business.phone}
                    onChange={(e) => patchBusiness({ phone: e.target.value })}
                  />
                </Field>
                <Field
                  label="Other phones"
                  htmlFor="settings-business-other-phones"
                  hint="Separate multiple numbers with commas."
                  error={errors["business.otherPhones"]}
                >
                  <Input
                    id="settings-business-other-phones"
                    value={current.business.otherPhones}
                    onChange={(e) => patchBusiness({ otherPhones: e.target.value })}
                  />
                </Field>
                <Field
                  label="Email"
                  htmlFor="settings-business-email"
                  required
                  error={errors["business.email"]}
                >
                  <Input
                    id="settings-business-email"
                    type="email"
                    value={current.business.email}
                    onChange={(e) => patchBusiness({ email: e.target.value })}
                  />
                </Field>
                <Field
                  label="WhatsApp"
                  htmlFor="settings-business-whatsapp"
                  error={errors["business.whatsapp"]}
                >
                  <Input
                    id="settings-business-whatsapp"
                    value={current.business.whatsapp}
                    onChange={(e) => patchBusiness({ whatsapp: e.target.value })}
                  />
                </Field>
                <Field
                  label="Website"
                  htmlFor="settings-business-website"
                  className="sm:col-span-2"
                  error={errors["business.website"]}
                >
                  <Input
                    id="settings-business-website"
                    value={current.business.website}
                    onChange={(e) => patchBusiness({ website: e.target.value })}
                  />
                </Field>
                <Field
                  label="Address"
                  htmlFor="settings-business-address"
                  className="sm:col-span-2"
                  error={errors["business.address"]}
                >
                  <Textarea
                    id="settings-business-address"
                    rows={2}
                    value={current.business.address}
                    onChange={(e) => patchBusiness({ address: e.target.value })}
                  />
                </Field>
              </div>
            </section>
            <section className="rounded-xl border border-border bg-card p-5">
              <h2 className="font-semibold">Social and SEO</h2>
              <div className="mt-4 grid gap-3">
                <Field
                  label="Instagram"
                  htmlFor="settings-social-instagram"
                  error={errors["social.instagram"]}
                >
                  <Input
                    id="settings-social-instagram"
                    value={current.social.instagram}
                    onChange={(e) => patchSocial({ instagram: e.target.value })}
                  />
                </Field>
                <Field
                  label="Facebook"
                  htmlFor="settings-social-facebook"
                  error={errors["social.facebook"]}
                >
                  <Input
                    id="settings-social-facebook"
                    value={current.social.facebook}
                    onChange={(e) => patchSocial({ facebook: e.target.value })}
                  />
                </Field>
                <Field
                  label="YouTube"
                  htmlFor="settings-social-youtube"
                  error={errors["social.youtube"]}
                >
                  <Input
                    id="settings-social-youtube"
                    value={current.social.youtube}
                    onChange={(e) => patchSocial({ youtube: e.target.value })}
                  />
                </Field>
                <Field
                  label="Other social links"
                  hint="Each link needs a label and a full http(s) URL."
                  error={errors["social.other"]}
                >
                  <div className="space-y-2">
                    {current.social.other.map((link, index) => (
                      <div
                        key={index}
                        className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_auto]"
                      >
                        <Input
                          aria-label={`Social link ${index + 1} label`}
                          placeholder="Label"
                          value={link.label}
                          onChange={(e) => updateSocialLink(index, { label: e.target.value })}
                        />
                        <Input
                          aria-label={`Social link ${index + 1} URL`}
                          placeholder="https://…"
                          value={link.url}
                          onChange={(e) => updateSocialLink(index, { url: e.target.value })}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="text-destructive"
                          aria-label={`Remove social link ${index + 1}`}
                          onClick={() => removeSocialLink(index)}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    ))}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={addSocialLink}
                      disabled={current.social.other.length >= MAX_SOCIAL_LINKS}
                    >
                      <Plus className="size-4" /> Add social link
                    </Button>
                  </div>
                </Field>
                <Field label="SEO title" htmlFor="settings-seo-title" error={errors["seo.title"]}>
                  <Input
                    id="settings-seo-title"
                    value={current.seo.title}
                    onChange={(e) => patchSeo({ title: e.target.value })}
                  />
                </Field>
                <Field
                  label="SEO description"
                  htmlFor="settings-seo-description"
                  error={errors["seo.description"]}
                >
                  <Textarea
                    id="settings-seo-description"
                    rows={2}
                    value={current.seo.description}
                    onChange={(e) => patchSeo({ description: e.target.value })}
                  />
                </Field>
                <Field
                  label="SEO image"
                  hint="Stored as a media key and resolved to its R2 URL. Pick from the Media Library or upload a new image from your device."
                  error={errors["seo.image"]}
                >
                  <ImageField
                    value={current.seo.image}
                    alt="SEO image"
                    folder="banners"
                    usingApi={catalog.usingApi}
                    onChange={(image) => patchSeo({ image })}
                  />
                </Field>
              </div>
            </section>
            <section className="rounded-xl border border-border bg-card p-5 xl:col-span-2">
              <h2 className="font-semibold">Website settings</h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <Field
                  label="Header CTA label"
                  htmlFor="settings-header-cta-label"
                  required
                  error={errors["website.headerCtaLabel"]}
                >
                  <Input
                    id="settings-header-cta-label"
                    value={current.website.headerCtaLabel}
                    onChange={(e) => patchWebsite({ headerCtaLabel: e.target.value })}
                  />
                </Field>
                <Field
                  label="Header CTA link"
                  htmlFor="settings-header-cta-link"
                  required
                  hint="A path like /plan or a full https:// URL."
                  error={errors["website.headerCtaLink"]}
                >
                  <Input
                    id="settings-header-cta-link"
                    value={current.website.headerCtaLink}
                    onChange={(e) => patchWebsite({ headerCtaLink: e.target.value })}
                  />
                </Field>
                <Field
                  label="Header phone"
                  htmlFor="settings-header-phone"
                  error={errors["website.headerPhone"]}
                >
                  <Input
                    id="settings-header-phone"
                    value={current.website.headerPhone}
                    onChange={(e) => patchWebsite({ headerPhone: e.target.value })}
                  />
                </Field>
                <Field
                  label="Footer copyright"
                  htmlFor="settings-footer-copyright"
                  error={errors["website.footerCopyright"]}
                >
                  <Input
                    id="settings-footer-copyright"
                    value={current.website.footerCopyright}
                    onChange={(e) => patchWebsite({ footerCopyright: e.target.value })}
                  />
                </Field>
                <Field
                  label="Footer description"
                  htmlFor="settings-footer-description"
                  className="sm:col-span-2"
                  error={errors["website.footerDescription"]}
                >
                  <Textarea
                    id="settings-footer-description"
                    rows={2}
                    value={current.website.footerDescription}
                    onChange={(e) => patchWebsite({ footerDescription: e.target.value })}
                  />
                </Field>
                <Field
                  label="Services"
                  className="sm:col-span-2"
                  hint="Listed in the website footer and services menu."
                  error={errors["website.services"]}
                >
                  <div className="space-y-2">
                    {current.website.services.map((service, index) => (
                      <div key={index} className="flex items-center gap-2">
                        <Input
                          aria-label={`Service ${index + 1}`}
                          value={service}
                          onChange={(e) => updateService(index, e.target.value)}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="text-destructive"
                          aria-label={`Remove service ${index + 1}`}
                          onClick={() => removeService(index)}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    ))}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={addService}
                      disabled={current.website.services.length >= MAX_SERVICES}
                    >
                      <Plus className="size-4" /> Add service
                    </Button>
                  </div>
                </Field>
                <div className="rounded-lg border border-border p-4 sm:col-span-2">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold">Website popup</p>
                      <p className="text-xs text-muted-foreground">
                        The enquiry popup shown when a visitor lands on the website.
                      </p>
                    </div>
                    <Switch
                      checked={current.website.popupEnabled}
                      onCheckedChange={(checked) => patchWebsite({ popupEnabled: checked })}
                      aria-label="Show the website popup"
                    />
                  </div>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <Field
                      label="Popup delay (seconds)"
                      htmlFor="settings-popup-delay"
                      hint="0 shows the popup immediately, up to 120 seconds."
                      error={errors["website.popupDelaySeconds"]}
                    >
                      <Input
                        id="settings-popup-delay"
                        type="number"
                        min={0}
                        max={120}
                        step={1}
                        value={current.website.popupDelaySeconds}
                        onChange={(e) =>
                          patchWebsite({
                            popupDelaySeconds: e.target.value === "" ? 0 : Number(e.target.value),
                          })
                        }
                      />
                    </Field>
                    <Field
                      label="Popup heading"
                      htmlFor="settings-popup-heading"
                      error={errors["website.popupHeading"]}
                    >
                      <Input
                        id="settings-popup-heading"
                        value={current.website.popupHeading}
                        onChange={(e) => patchWebsite({ popupHeading: e.target.value })}
                      />
                    </Field>
                    <Field
                      label="Popup description"
                      htmlFor="settings-popup-description"
                      className="sm:col-span-2"
                      error={errors["website.popupDescription"]}
                    >
                      <Textarea
                        id="settings-popup-description"
                        rows={2}
                        value={current.website.popupDescription}
                        onChange={(e) => patchWebsite({ popupDescription: e.target.value })}
                      />
                    </Field>
                  </div>
                </div>
              </div>
            </section>
          </div>
          {catalog.usingApi ? null : (
            <div className="mt-5 rounded-xl border border-destructive/30 bg-card p-5">
              <h2 className="font-semibold text-destructive">Reset demo data</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Restores the original sample dataset and removes browser-created demo changes. This
                is only available while the CRM runs on the local demo store.
              </p>
              <Button variant="destructive" className="mt-4" onClick={() => setResetOpen(true)}>
                Reset Demo Data
              </Button>
            </div>
          )}
        </>
      ) : null}
      <ConfirmDialog
        open={restoreOpen}
        onOpenChange={setRestoreOpen}
        title="Restore default settings?"
        description="This replaces the saved business, social, SEO and website settings with the Dream Planet defaults. Any unsaved edits on this page are discarded."
        confirmLabel="Restore defaults"
        onConfirm={() => {
          setRestoreOpen(false);
          void restore();
        }}
      />
      {catalog.usingApi ? null : (
        <ConfirmDialog
          open={resetOpen}
          onOpenChange={setResetOpen}
          title="Reset all demo data?"
          description="This replaces every locally edited CRM record with the original demo dataset."
          confirmLabel="Reset demo data"
          onConfirm={resetDemoData}
        />
      )}
    </div>
  );
}

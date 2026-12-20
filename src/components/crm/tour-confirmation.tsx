import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Download, Printer, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  buildTourConfirmation,
  downloadTourConfirmationPdf,
  type TourConfirmation,
} from "@/lib/crm/tour-document";
import type { ConfirmedClient } from "@/lib/crm/types";

/**
 * Print preview and printout for a confirmed client's tour confirmation. Mounted
 * straight into `document.body` so the `@media print` rules in styles.css can hide
 * the rest of the CRM and print only the A4 sheet. Escape or the close button
 * returns the operator to the page behind it.
 */
export function TourPrintPortal({
  client,
  onClose,
}: {
  client: ConfirmedClient;
  onClose: () => void;
}) {
  const model = buildTourConfirmation(client);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Tour confirmation for ${model.customerName}`}
      className="crm-print-layer fixed inset-0 z-50 overflow-auto bg-ink/60 p-4 sm:p-8"
    >
      <div className="mx-auto flex w-full max-w-[210mm] flex-col gap-3">
        <div className="crm-print-hide flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-2 shadow-card">
          <p className="px-2 text-sm text-muted-foreground">Print preview · A4 tour confirmation</p>
          <div className="ml-auto flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void downloadTourConfirmationPdf(client)}
            >
              <Download className="size-4" />
              Download PDF
            </Button>
            <Button size="sm" onClick={() => window.print()}>
              <Printer className="size-4" />
              Print
            </Button>
            <Button variant="ghost" size="icon" aria-label="Close print preview" onClick={onClose}>
              <X className="size-4" />
            </Button>
          </div>
        </div>
        <TourSheet model={model} />
      </div>
    </div>,
    document.body,
  );
}

/** The A4 page itself: the same model and the same content order as the PDF. */
function TourSheet({ model }: { model: TourConfirmation }) {
  return (
    <article className="crm-tour-sheet mx-auto w-full rounded-lg bg-white p-8 text-black shadow-raised sm:p-10">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-black/15 pb-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-black/55">
            {model.brand}
          </p>
          <h2 className="mt-1 font-display text-2xl font-semibold">{model.title}</h2>
          <p className="mt-1 text-sm text-black/70">{model.summary}</p>
        </div>
        <div className="text-right text-xs text-black/60">
          <p>Booking reference</p>
          <p className="mt-0.5 font-mono text-sm text-black">{model.reference}</p>
          <p className="mt-2">Travel dates</p>
          <p className="mt-0.5 text-sm text-black">{model.travelDates}</p>
        </div>
      </header>
      <p className="mt-4 text-sm text-black/80">
        Dear {model.customerName}, thank you for confirming your tour with {model.brand}. These are
        your booking details.
      </p>
      <div className="mt-5 space-y-5">
        {model.sections.map((block) => (
          <section key={block.title}>
            <h3 className="border-b border-black/10 pb-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-black/55">
              {block.title}
            </h3>
            {block.fields.length > 0 ? (
              <dl className="mt-2 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
                {block.fields.map((row) => (
                  <div key={row.label}>
                    <dt className="text-xs text-black/55">{row.label}</dt>
                    <dd className="font-medium">{row.value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
            {block.list.length > 0 ? (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                {block.list.map((entry, index) => (
                  <li key={`${block.title}-${index}`}>{entry}</li>
                ))}
              </ul>
            ) : null}
          </section>
        ))}
      </div>
      <footer className="mt-6 border-t border-black/15 pt-3 text-xs text-black/55">
        {model.footer}
      </footer>
    </article>
  );
}

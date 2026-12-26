import type { ReactNode } from "react";
import { Pencil } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { StatusBadge, enquiryTone } from "./ui";
import { formatDate } from "@/lib/crm/format";
import {
  ENQUIRY_STATUSES,
  type City,
  type Destination,
  type Enquiry,
  type EnquiryStatus,
  type TravelPackage,
} from "@/lib/crm/types";

const DESTINATION_LABEL = /destination/i;
const TRIP_LABEL =
  /\b(dates?|travel month|month|travell?ers|delegates|adults?|children|children['’]s ages|duration|budget)\b/i;

/** Splits the submitted form fields into trip details and everything else. */
export function groupEnquiryFields(
  enquiry: Enquiry,
): { trip: { label: string; value: string }[]; additional: { label: string; value: string }[] } {
  const destinationShown = Boolean(enquiry.destinationId || enquiry.customDestination);
  const trip: { label: string; value: string }[] = [];
  const additional: { label: string; value: string }[] = [];
  for (const field of enquiry.fields) {
    const label = field.label.trim();
    const value = field.value.trim();
    if (!label || !value) continue;
    // The destination rows above already show the destination; a stored
    // destination answer would only repeat it.
    if (destinationShown && DESTINATION_LABEL.test(label)) continue;
    (TRIP_LABEL.test(label) ? trip : additional).push({ label, value });
  }
  return { trip, additional };
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-b border-border/70 px-6 py-5 last:border-b-0">
      <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </h3>
      {children}
    </section>
  );
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[9rem_1fr] gap-3 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words whitespace-pre-wrap text-foreground">{children}</dd>
    </div>
  );
}

function DetailList({ children }: { children: ReactNode }) {
  return <dl className="space-y-2.5">{children}</dl>;
}

/**
 * Read-only enquiry drawer opened by clicking a row. Every value comes from the
 * stored record; rows for values the visitor didn't submit are left out.
 */
export function EnquiryDetailsSheet({
  enquiry,
  destinations,
  packages,
  cities,
  onOpenChange,
  onEdit,
  onDelete,
  onConvert,
  onStatusChange,
}: {
  enquiry: Enquiry;
  destinations: Destination[];
  packages: TravelPackage[];
  cities: City[];
  onOpenChange: (open: boolean) => void;
  onEdit: (enquiry: Enquiry) => void;
  onDelete: (enquiry: Enquiry) => void;
  onConvert: (enquiry: Enquiry) => void;
  onStatusChange: (enquiry: Enquiry, status: EnquiryStatus) => void;
}) {
  const destination = enquiry.destinationId
    ? destinations.find(
        (item) => item.id === enquiry.destinationId || item.slug === enquiry.destinationId,
      )
    : undefined;
  const travelPackage = enquiry.packageId
    ? packages.find((item) => item.id === enquiry.packageId || item.slug === enquiry.packageId)
    : undefined;
  const city = enquiry.departureCityId
    ? cities.find(
        (item) => item.id === enquiry.departureCityId || item.slug === enquiry.departureCityId,
      )
    : undefined;
  const customDestination = enquiry.customDestination.trim();
  const { trip, additional } = groupEnquiryFields(enquiry);
  const submittedAt = enquiry.submittedAt
    ? formatDate(enquiry.submittedAt, "d MMM yyyy, HH:mm")
    : "";
  const hasAdditional =
    enquiry.message.trim().length > 0 || additional.length > 0 || enquiry.notes.length > 0;

  return (
    <Sheet open onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-xl">
        <SheetHeader className="border-b border-border px-6 py-5 text-left">
          <div className="flex items-start justify-between gap-3 pr-8">
            <div className="min-w-0">
              <SheetTitle className="truncate">{enquiry.name}</SheetTitle>
              <SheetDescription>{enquiry.type} enquiry</SheetDescription>
            </div>
            <StatusBadge tone={enquiryTone(enquiry.status)}>{enquiry.status}</StatusBadge>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Select
              value={enquiry.status}
              onValueChange={(value) => onStatusChange(enquiry, value as EnquiryStatus)}
            >
              <SelectTrigger aria-label="Update enquiry status" className="h-8 w-40 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ENQUIRY_STATUSES.map((status) => (
                  <SelectItem key={status} value={status}>
                    {status}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {enquiry.status !== "Converted" ? (
              <Button size="sm" variant="outline" onClick={() => onConvert(enquiry)}>
                Convert
              </Button>
            ) : null}
          </div>
        </SheetHeader>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <Section title="Customer information">
            <DetailList>
              <DetailRow label="Full name">{enquiry.name}</DetailRow>
              {enquiry.phone.trim() ? <DetailRow label="Phone">{enquiry.phone}</DetailRow> : null}
              {enquiry.email.trim() ? <DetailRow label="Email">{enquiry.email}</DetailRow> : null}
            </DetailList>
          </Section>

          <Section title="Trip information">
            <DetailList>
              <DetailRow label="Enquiry type">{enquiry.type}</DetailRow>
              {enquiry.destinationId ? (
                <DetailRow label="Destination">
                  {destination?.name ?? enquiry.destinationId}
                </DetailRow>
              ) : null}
              {customDestination ? (
                <DetailRow label="Custom destination">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                      Custom
                    </span>
                    <span>{customDestination}</span>
                  </span>
                </DetailRow>
              ) : null}
              {enquiry.packageId ? (
                <DetailRow label="Package">
                  {travelPackage?.title ?? enquiry.packageId}
                </DetailRow>
              ) : null}
              {enquiry.departureCityId ? (
                <DetailRow label="Departure city">{city?.name ?? enquiry.departureCityId}</DetailRow>
              ) : null}
              {trip.map((field) => (
                <DetailRow key={`trip-${field.label}`} label={field.label}>
                  {field.value}
                </DetailRow>
              ))}
            </DetailList>
          </Section>

          {hasAdditional ? (
            <Section title="Additional information">
              <DetailList>
                {enquiry.message.trim() ? (
                  <DetailRow label="Message">{enquiry.message.trim()}</DetailRow>
                ) : null}
                {additional.map((field) => (
                  <DetailRow key={`field-${field.label}`} label={field.label}>
                    {field.value}
                  </DetailRow>
                ))}
              </DetailList>
              {enquiry.notes.length > 0 ? (
                <div className="mt-4">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Internal notes
                  </p>
                  <ul className="space-y-1.5">
                    {enquiry.notes.map((note) => (
                      <li
                        key={note.id}
                        className="rounded-lg border border-border px-3 py-2 text-sm"
                      >
                        <p className="break-words whitespace-pre-wrap">{note.text}</p>
                        <p className="text-xs text-muted-foreground">
                          {formatDate(note.at, "d MMM yyyy, HH:mm")}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </Section>
          ) : null}

          <Section title="Enquiry metadata">
            <DetailList>
              <DetailRow label="Enquiry ID">{enquiry.id}</DetailRow>
              {submittedAt ? <DetailRow label="Submitted">{submittedAt}</DetailRow> : null}
              <DetailRow label="Status">
                <StatusBadge tone={enquiryTone(enquiry.status)}>{enquiry.status}</StatusBadge>
              </DetailRow>
              {enquiry.followUpDate ? (
                <DetailRow label="Follow-up date">{formatDate(enquiry.followUpDate)}</DetailRow>
              ) : null}
            </DetailList>
          </Section>
        </div>

        <SheetFooter className="flex-row items-center justify-between border-t border-border px-6 py-4 sm:justify-between">
          <Button
            variant="ghost"
            size="sm"
            className="text-destructive"
            onClick={() => onDelete(enquiry)}
          >
            Delete
          </Button>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Close
            </Button>
            <Button size="sm" onClick={() => onEdit(enquiry)}>
              <Pencil className="size-3.5" />
              Edit
            </Button>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}




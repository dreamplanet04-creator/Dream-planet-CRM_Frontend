import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "./ui";
import { errorMessage, fieldErrors } from "@/lib/crm/api-client";
import { convertEndDate, suggestedEnquiryStartDate } from "@/lib/crm/enquiry-convert";
import type { Enquiry, TravelPackage } from "@/lib/crm/types";

/**
 * Asks for the travel dates a confirmed client requires before converting an
 * enquiry. The start date is prefilled from the enquiry's travel month (or
 * today) and the end date follows the package length until the admin edits it.
 */
export function ConvertEnquiryDialog({
  enquiry,
  travelPackage,
  onConvert,
  onClose,
}: {
  enquiry: Enquiry;
  travelPackage: TravelPackage;
  onConvert: (dates: { startDate: string; endDate: string }) => Promise<void>;
  onClose: () => void;
}) {
  const days = Math.max(1, Math.trunc(Number(travelPackage.days) || 1));
  const [startDate, setStartDate] = useState(() => suggestedEnquiryStartDate(enquiry));
  const [endDate, setEndDate] = useState(() =>
    convertEndDate(suggestedEnquiryStartDate(enquiry), days),
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const changeStart = (value: string) => {
    setStartDate(value);
    if (value) setEndDate(convertEndDate(value, days));
    setError("");
  };

  const convert = async () => {
    if (!startDate || !endDate) {
      setError("Choose the travel start and end dates.");
      return;
    }
    if (endDate < startDate) {
      setError("End date cannot be before the start date.");
      return;
    }
    setError("");
    setSaving(true);
    try {
      await onConvert({ startDate, endDate });
    } catch (caught) {
      const parsed = fieldErrors(caught, ["startDate", "endDate"]);
      setError(
        parsed.fields["startDate"] ??
          parsed.fields["endDate"] ??
          parsed.form ??
          errorMessage(caught),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Convert to confirmed client</DialogTitle>
          <DialogDescription>
            Create a confirmed client for {enquiry.name} from {travelPackage.title}. Travel dates
            are required for the booking record.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Travel start date" htmlFor="convert-start-date" required>
            <Input
              id="convert-start-date"
              type="date"
              value={startDate}
              onChange={(e) => changeStart(e.target.value)}
            />
          </Field>
          <Field
            label="Travel end date"
            htmlFor="convert-end-date"
            required
            hint={`${days} ${days === 1 ? "day" : "days"} from the start date unless changed.`}
          >
            <Input
              id="convert-end-date"
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setError("");
              }}
            />
          </Field>
        </div>
        {error ? (
          <p role="alert" className="text-sm font-medium text-destructive">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={() => void convert()} disabled={saving}>
            {saving ? "Converting…" : "Convert to confirmed client"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

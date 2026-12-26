import { addDaysIso, todayIso } from "./format";
import type { Enquiry } from "./types";

const MONTH_NAMES = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

/** Label of a submitted answer that carries the visitor's travel timing. */
const TRAVEL_TIMING_LABEL = /date|month|departure|travel/i;

function validIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/**
 * Reads a travel start date from an answer like `2027-03-04`, `2027-03` or
 * `March 2027` (the wording the Website writes for month inputs). Returns an
 * empty string when nothing usable is present.
 */
export function parseTravelStart(value: string): string {
  const text = value.trim();
  const iso = /^(\d{4}-\d{2}-\d{2})$/.exec(text);
  if (iso) return validIsoDate(iso[1]!) ? iso[1]! : "";

  const monthInput = /^(\d{4})-(\d{2})$/.exec(text);
  if (monthInput) {
    const candidate = `${monthInput[1]}-${monthInput[2]}-01`;
    return validIsoDate(candidate) ? candidate : "";
  }

  const named = /\b([A-Za-z]+)\s+(\d{4})\b/.exec(text);
  if (named) {
    const month = MONTH_NAMES.indexOf(named[1]!.toLowerCase());
    if (month !== -1) {
      const candidate = `${named[2]}-${String(month + 1).padStart(2, "0")}-01`;
      return validIsoDate(candidate) ? candidate : "";
    }
  }
  return "";
}

/**
 * Start date suggestion for the conversion dialog: the enquiry's submitted
 * travel month/date when one can be read, today otherwise.
 */
export function suggestedEnquiryStartDate(enquiry: Enquiry): string {
  for (const field of enquiry.fields) {
    if (!TRAVEL_TIMING_LABEL.test(field.label)) continue;
    const parsed = parseTravelStart(field.value);
    if (parsed) return parsed;
  }
  return todayIso();
}

/** Inclusive end date for a package of `days` starting on `startDate`. */
export function convertEndDate(startDate: string, days: number): string {
  const nights = Math.max(1, Math.trunc(Number(days) || 1)) - 1;
  return addDaysIso(startDate, nights);
}

import { describe, expect, it } from "vitest";
import {
  convertEndDate,
  parseTravelStart,
  suggestedEnquiryStartDate,
} from "@/lib/crm/enquiry-convert";
import { todayIso } from "@/lib/crm/format";
import type { Enquiry } from "@/lib/crm/types";

function enquiry(fields: { label: string; value: string }[] = []): Enquiry {
  return {
    id: "enq-001",
    sample: false,
    type: "Custom trip",
    name: "Asha Rao",
    phone: "+91 98765 43210",
    email: "",
    destinationId: "",
    customDestination: "",
    packageId: "",
    departureCityId: "",
    submittedAt: "2026-01-02T09:00:00.000Z",
    status: "New",
    fields,
    message: "",
    notes: [],
    followUpDate: "",
  };
}

describe("parseTravelStart", () => {
  it("reads ISO dates, month inputs and month-name wording", () => {
    expect(parseTravelStart("2027-03-04")).toBe("2027-03-04");
    expect(parseTravelStart("2027-03")).toBe("2027-03-01");
    expect(parseTravelStart("March 2027")).toBe("2027-03-01");
    expect(parseTravelStart("  February 2027 ")).toBe("2027-02-01");
  });

  it("ignores wording that is not a date", () => {
    expect(parseTravelStart("")).toBe("");
    expect(parseTravelStart("5–7 nights")).toBe("");
    expect(parseTravelStart("Sometime next year")).toBe("");
    expect(parseTravelStart("2027-02-31")).toBe("");
  });
});

describe("conversion dates", () => {
  it("suggests the enquiry's travel month when one was submitted", () => {
    expect(
      suggestedEnquiryStartDate(
        enquiry([
          { label: "Travellers", value: "2" },
          { label: "Travel month", value: "March 2027" },
        ]),
      ),
    ).toBe("2027-03-01");
  });

  it("falls back to today when the enquiry has no usable travel date", () => {
    expect(suggestedEnquiryStartDate(enquiry([{ label: "Travellers", value: "2" }]))).toBe(
      todayIso(),
    );
  });

  it("derives an inclusive end date from the package length", () => {
    expect(convertEndDate("2027-03-01", 5)).toBe("2027-03-05");
    expect(convertEndDate("2027-03-01", 1)).toBe("2027-03-01");
    expect(convertEndDate("", 5)).toBe("");
  });
});

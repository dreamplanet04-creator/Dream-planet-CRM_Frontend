import { createClientOnlyFn } from "@tanstack/react-start";
import type { jsPDF } from "jspdf";

import { formatDateRange, slugify } from "./format";
import type { ConfirmedClient } from "./types";

/**
 * The tour confirmation a confirmed client is handed before travelling. The same
 * model feeds the printable sheet (`TourPrintPortal`) and the jsPDF download, so
 * printing and downloading always show identical content.
 */

/** Brand line on the document; matches the business name in the CRM seed settings. */
export const TOUR_CONFIRMATION_BRAND = "Dream Planet Travel Agency";

export interface TourDocumentField {
  label: string;
  value: string;
}

export interface TourDocumentSection {
  title: string;
  fields: TourDocumentField[];
  /** Free-text lines rendered as a bulleted list (inclusions, notes, ...). */
  list: string[];
}

export interface TourConfirmation {
  brand: string;
  title: string;
  /** Confirmed-client id, quoted so the office can find the record. */
  reference: string;
  customerName: string;
  /** "Kashmir Delight · 5 Days / 4 Nights" */
  summary: string;
  travelDates: string;
  sections: TourDocumentSection[];
  footer: string;
}

const whole = (value: number) => Math.max(0, Math.trunc(Number(value) || 0));

/**
 * Amounts are written as ASCII text ("INR 80,000") rather than "₹" so the PDF's
 * built-in Helvetica font can render every character it is given.
 */
const money = (value: number) => `INR ${whole(value).toLocaleString("en-IN")}`;

function field(label: string, value: string | undefined): TourDocumentField | null {
  const text = (value ?? "").trim();
  return text.length > 0 ? { label, value: text } : null;
}

/** Only newlines split a list: package inclusions are comma-joined phrases in one line. */
function listOf(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function section(title: string, fields: (TourDocumentField | null)[]): TourDocumentSection {
  return {
    title,
    fields: fields.filter((entry): entry is TourDocumentField => entry !== null),
    list: [],
  };
}

function listSection(title: string, value: string): TourDocumentSection {
  return { title, fields: [], list: listOf(value) };
}

/**
 * Builds the confirmation document for a confirmed client. Blank optional fields
 * and sections with no content are dropped, so a short booking prints a short
 * document instead of a page of empty rows.
 */
export function buildTourConfirmation(client: ConfirmedClient): TourConfirmation {
  const packageName = client.packageName.trim() || "Tour package";
  const duration = `${whole(client.days)} Days / ${whole(client.nights)} Nights`;
  const travelDates = formatDateRange(client.startDate, client.endDate, "Dates to be confirmed");
  const sections = [
    section("Traveller", [
      field("Full name", client.fullName),
      field("Mobile", client.phone),
      field("Email", client.email),
      field("Address", client.address),
      field("Emergency contact", client.emergencyContact),
      field("Travellers", client.travellers > 0 ? String(whole(client.travellers)) : ""),
    ]),
    section("Tour", [
      field("Package", packageName),
      field("Destination", client.destination),
      field("Departure city", client.departureCity),
      field("Travel dates", travelDates),
      field("Duration", duration),
      field("Hotel", client.hotel),
      field("Transport", client.transport),
      field("Pickup", client.pickup),
    ]),
    section("Payment", [
      field("Total tour amount", money(client.totalAmount)),
      field("Advance received", money(client.advanceReceived)),
      field("Remaining balance", money(client.remainingAmount)),
      field("Payment status", client.paymentStatus),
    ]),
    listSection("Inclusions", client.inclusions),
    listSection("Exclusions", client.exclusions),
    listSection("Special instructions", client.specialInstructions),
    listSection("Notes", client.notes),
  ].filter((entry) => entry.fields.length > 0 || entry.list.length > 0);

  return {
    brand: TOUR_CONFIRMATION_BRAND,
    title: "Tour Confirmation",
    reference: client.id,
    customerName: client.fullName.trim() || "Traveller",
    summary: `${packageName} · ${duration}`,
    travelDates,
    sections,
    footer: `Please carry this confirmation and a valid photo ID while travelling. For any change, contact ${TOUR_CONFIRMATION_BRAND}.`,
  };
}

/** `dream-planet-confirmation-<name>-<startDate>.pdf`, safe for every file system. */
export function tourConfirmationFileName(client: ConfirmedClient): string {
  const name = slugify(client.fullName) || "client";
  const start = slugify(client.startDate) || "undated";
  return `dream-planet-confirmation-${name}-${start}.pdf`;
}

const PAGE_MARGIN = 16;
const ROW_HEIGHT = 6;
const LABEL_WIDTH = 52;

/**
 * Lays the confirmation out in an A4 PDF with jsPDF's built-in Helvetica, so the
 * download needs no server rendering and works offline. Returned rather than saved
 * so tests can inspect the rendered bytes without triggering a browser download.
 *
 * jsPDF only ships browser and Node bundles whose `exports` map has no condition the
 * Cloudflare worker resolves, so the drawing code is marked client-only and jsPDF is
 * imported lazily: the server bundle drops the body, and the browser fetches jsPDF
 * the first time a confirmation is exported.
 */
export const createTourConfirmationPdf = createClientOnlyFn(
  async (client: ConfirmedClient): Promise<jsPDF> => {
    const { jsPDF: JsPdf } = await import("jspdf");
    const model = buildTourConfirmation(client);
    const pdf = new JsPdf({ unit: "mm", format: "a4" });
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const contentWidth = pageWidth - PAGE_MARGIN * 2;
    const bottom = pageHeight - PAGE_MARGIN;
    let y = PAGE_MARGIN;
    const ensureSpace = (height: number) => {
      if (y + height <= bottom) return;
      pdf.addPage();
      y = PAGE_MARGIN;
    };

    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(10);
    pdf.text(model.brand.toUpperCase(), PAGE_MARGIN, y);
    y += 9;
    pdf.setFontSize(20);
    pdf.text(model.title, PAGE_MARGIN, y);
    y += 7;
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(10);
    pdf.text(`Booking reference: ${model.reference}`, PAGE_MARGIN, y);
    y += 5;
    pdf.text(`${model.customerName} · ${model.travelDates}`, PAGE_MARGIN, y);
    y += 4;
    pdf.setDrawColor(0);
    pdf.setLineWidth(0.4);
    pdf.line(PAGE_MARGIN, y, pageWidth - PAGE_MARGIN, y);
    y += 8;

    for (const block of model.sections) {
      ensureSpace(12);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(10);
      pdf.text(block.title.toUpperCase(), PAGE_MARGIN, y);
      y += 5.5;
      pdf.setFont("helvetica", "normal");
      for (const row of block.fields) {
        const lines = pdf.splitTextToSize(row.value, contentWidth - LABEL_WIDTH - 4) as string[];
        ensureSpace(lines.length * ROW_HEIGHT);
        pdf.setTextColor(110);
        pdf.text(row.label, PAGE_MARGIN, y);
        pdf.setTextColor(0);
        pdf.text(lines, PAGE_MARGIN + LABEL_WIDTH, y);
        y += lines.length * ROW_HEIGHT;
      }
      for (const entry of block.list) {
        const lines = pdf.splitTextToSize(entry, contentWidth - 5) as string[];
        ensureSpace(lines.length * ROW_HEIGHT);
        pdf.text("•", PAGE_MARGIN, y);
        pdf.text(lines, PAGE_MARGIN + 5, y);
        y += lines.length * ROW_HEIGHT;
      }
      y += 4;
    }

    ensureSpace(14);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.setTextColor(110);
    pdf.text(pdf.splitTextToSize(model.footer, contentWidth) as string[], PAGE_MARGIN, y);

    return pdf;
  },
);

/** Builds the PDF and saves it, returning the file name that was written. */
export const downloadTourConfirmationPdf = createClientOnlyFn(
  async (client: ConfirmedClient): Promise<string> => {
    const fileName = tourConfirmationFileName(client);
    const pdf = await createTourConfirmationPdf(client);
    pdf.save(fileName);
    return fileName;
  },
);

import { describe, expect, it } from "vitest";

import type { ApiMediaRecord } from "@/lib/crm/api-catalog";
import { ApiError } from "@/lib/crm/api-client";
import {
  formatFileSize,
  isPdfMediaRecord,
  mediaDisplayName,
  resolveMediaRecordUrls,
  uploadMedia,
  validateMediaFile,
} from "@/lib/crm/media";

function fileOf(name: string, type: string, bytes = 4): File {
  return new File([new Uint8Array(bytes).fill(1)], name, { type });
}

describe("media upload validation (client)", () => {
  it("accepts matching image and PDF files", () => {
    expect(() => validateMediaFile(fileOf("photo.png", "image/png"), "image")).not.toThrow();
    expect(() => validateMediaFile(fileOf("photo.jpeg", "image/jpeg"), "image")).not.toThrow();
    expect(() => validateMediaFile(fileOf("photo.webp", "image/webp"), "image")).not.toThrow();
    expect(() => validateMediaFile(fileOf("days.pdf", "application/pdf"), "pdf")).not.toThrow();
  });

  it("rejects unsupported types, mismatched extensions, empty and oversized files", () => {
    expect(() => validateMediaFile(fileOf("script.svg", "image/svg+xml"), "image")).toThrow(
      /JPEG, PNG and WebP/,
    );
    expect(() => validateMediaFile(fileOf("photo.jpg", "image/png"), "image")).toThrow(/\.png/);
    expect(() => validateMediaFile(fileOf("days.txt", "application/pdf"), "pdf")).toThrow(/\.pdf/);
    expect(() => validateMediaFile(fileOf("days.pdf", "application/pdf", 0), "pdf")).toThrow(
      /empty/,
    );
    const tooBig = fileOf("big.pdf", "application/pdf");
    Object.defineProperty(tooBig, "size", { value: 10 * 1024 * 1024 + 1 });
    expect(() => validateMediaFile(tooBig, "pdf")).toThrow(/10 MB or smaller/);
  });

  it("rejects folders outside the backend upload catalogue before any request", async () => {
    const caught = await uploadMedia(fileOf("days.pdf", "application/pdf"), {
      kind: "pdf",
      folder: "destinations",
    }).catch((error: unknown) => error);

    expect(caught).toBeInstanceOf(ApiError);
    expect((caught as ApiError).message).toMatch(/Folder must be one of/);
  });
});

describe("media metadata helpers", () => {
  const imageRecord: ApiMediaRecord = {
    key: "kashmir",
    objectKey: "media/site/kashmir/kashmir.jpg",
    url: "https://cdn.test/kashmir.jpg",
  };
  const pdfRecord: ApiMediaRecord = {
    key: "itineraries-days-1a2b3c4d",
    objectKey: "media/pdfs/itineraries/days.pdf",
    url: "https://cdn.test/days.pdf",
    kind: "pdf",
    filename: "kashmir-days.pdf",
    contentType: "application/pdf",
    size: 2048,
  };

  it("detects PDF records from metadata or object keys", () => {
    expect(isPdfMediaRecord(pdfRecord)).toBe(true);
    expect(isPdfMediaRecord(imageRecord)).toBe(false);
    expect(
      isPdfMediaRecord({ ...imageRecord, key: "legacy-pdf", objectKey: "media/pdfs/old.pdf" }),
    ).toBe(true);
  });

  it("formats display names and file sizes", () => {
    expect(mediaDisplayName(pdfRecord)).toBe("kashmir-days.pdf");
    expect(mediaDisplayName(imageRecord)).toBe("kashmir");
    expect(formatFileSize(undefined)).toBe("");
    expect(formatFileSize(512)).toBe("512 B");
    expect(formatFileSize(2048)).toBe("2 KB");
    expect(formatFileSize(5 * 1024 * 1024)).toBe("5.0 MB");
  });
});

describe("media record URL resolution", () => {
  const legacyRecord: ApiMediaRecord = {
    key: "kashmir",
    objectKey: "media/site/kashmir/kashmir.jpg",
    url: null,
  };

  it("resolves legacy object keys from the configured public base URL", () => {
    const records = resolveMediaRecordUrls([legacyRecord], "https://cdn.test/r2///");

    expect(records[0]?.url).toBe("https://cdn.test/r2/media/site/kashmir/kashmir.jpg");
    expect(legacyRecord.url).toBeNull();
  });

  it("preserves backend URLs and does not create URLs for unsafe object keys", () => {
    const uploaded: ApiMediaRecord = {
      ...legacyRecord,
      url: "https://upload.cdn.test/kashmir.jpg",
    };
    const invalid: ApiMediaRecord = {
      ...legacyRecord,
      key: "invalid",
      objectKey: "media/site/../private.jpg",
    };

    const records = resolveMediaRecordUrls([uploaded, invalid], "https://cdn.test");

    expect(records[0]?.url).toBe(uploaded.url);
    expect(records[1]).toBe(invalid);
  });

  it("rejects a configured public base URL with a non-HTTP protocol", () => {
    expect(() => resolveMediaRecordUrls([legacyRecord], "javascript:alert(1)")).toThrow(
      /http or https/,
    );
  });
});

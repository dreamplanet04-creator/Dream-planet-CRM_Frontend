import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const ok = (data: unknown) => jsonResponse({ success: true, data });

const DESTINATION_KEY = "destinations-kerala-1a2b3c4d";
const DESTINATION_URL =
  "https://media.dreamplanet.example/media/images/destinations/7c1d2e3f-kerala.png";
const DESTINATION_RECORD = {
  key: DESTINATION_KEY,
  objectKey: "media/images/destinations/7c1d2e3f-kerala.png",
  url: DESTINATION_URL,
  kind: "image",
  folder: "destinations",
  filename: "kerala.png",
  contentType: "image/png",
  size: 4,
  published: true,
};

const EXISTING_URL = "https://media.dreamplanet.example/media/images/packages/0a1b2c3d-beach.png";
const GALLERY_RECORDS: Record<string, { key: string; objectKey: string; url: string }> = {
  "beach.png": {
    key: "packages-beach-1a2b3c4d",
    objectKey: "media/images/packages/1f2e3d4c-beach.png",
    url: "https://media.dreamplanet.example/media/images/packages/1f2e3d4c-beach.png",
  },
  "hills.webp": {
    key: "packages-hills-5e6f7a8b",
    objectKey: "media/images/packages/2a3b4c5d-hills.webp",
    url: "https://media.dreamplanet.example/media/images/packages/2a3b4c5d-hills.webp",
  },
};

const imageFile = (name: string, type = "image/png"): File =>
  new File([new Uint8Array(4).fill(1)], name, { type });

interface FakeUpload {
  url: string;
  contentType: string;
  size: number;
}

/**
 * The upload API sends raw file bytes with XMLHttpRequest, not fetch. This fake
 * records every upload and answers with whatever the test asks for.
 */
function installFakeXhr(
  respond: (upload: FakeUpload) => { status: number; body: unknown },
): FakeUpload[] {
  const uploads: FakeUpload[] = [];
  class FakeXhr {
    status = 0;
    responseText = "";
    upload: {
      onprogress?: (event: { lengthComputable: boolean; loaded: number; total: number }) => void;
    } = {};
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    onabort: (() => void) | null = null;
    private url = "";
    private contentType = "";
    open(_method: string, url: string): void {
      this.url = url;
    }
    setRequestHeader(name: string, value: string): void {
      if (name.toLowerCase() === "content-type") this.contentType = value;
    }
    abort(): void {
      this.onabort?.();
    }
    send(file: File): void {
      const upload = { url: this.url, contentType: this.contentType, size: file.size };
      uploads.push(upload);
      const answer = respond(upload);
      this.status = answer.status;
      this.upload.onprogress?.({ lengthComputable: true, loaded: file.size, total: file.size });
      this.responseText = JSON.stringify(answer.body);
      this.onload?.();
    }
  }
  vi.stubGlobal("XMLHttpRequest", FakeXhr);
  return uploads;
}

describe("ImageField device uploads", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.resetModules();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function prepareToken(): Promise<void> {
    const { setTokenProvider } = await import("@/lib/crm/api-client");
    setTokenProvider(async () => "id-token");
  }

  /** Controlled host so the uploaded R2 URL shows up in the field preview. */
  async function renderField(usingApi: boolean): Promise<void> {
    const { ImageField } = await import("@/components/crm/editors");
    function Host() {
      const [image, setImage] = useState("");
      return (
        <>
          <ImageField
            value={image}
            alt="Destination"
            folder="destinations"
            usingApi={usingApi}
            onChange={setImage}
          />
          <output data-testid="field-value">{image}</output>
        </>
      );
    }
    render(<Host />);
  }

  it("uploads a destination image from the device into the R2 media library", async () => {
    await prepareToken();
    const media: unknown[] = [];
    let mediaGets = 0;
    const uploads = installFakeXhr(() => {
      // The backend stores the object in R2 and records it in the media library.
      media.push(DESTINATION_RECORD);
      return { status: 201, body: { success: true, data: DESTINATION_RECORD } };
    });
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/crm/media")) {
        mediaGets += 1;
        return ok(media);
      }
      throw new Error(`Unexpected request ${url}`);
    });

    await renderField(true);

    expect(await screen.findByRole("button", { name: /upload from device/i })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Upload image from device"), {
      target: { files: [imageFile("kerala.png")] },
    });

    // The bytes go to the R2 `destinations` folder through the CRM upload API.
    await waitFor(() => expect(uploads).toHaveLength(1));
    expect(uploads[0]?.url).toContain("/crm/media/uploads?");
    expect(uploads[0]?.url).toContain("kind=image");
    expect(uploads[0]?.url).toContain("folder=destinations");
    expect(uploads[0]?.url).toContain("filename=kerala.png");
    expect(uploads[0]?.contentType).toBe("image/png");

    // The field previews the new R2 image and stores its URL for the form.
    expect(await screen.findByRole("img", { name: "Destination" })).toHaveAttribute(
      "src",
      DESTINATION_URL,
    );
    expect(screen.getByTestId("field-value")).toHaveTextContent(DESTINATION_URL);

    // The media library is reloaded, so saving turns the URL back into the media key.
    await waitFor(() => expect(mediaGets).toBe(2));
    const { mediaUrlToKey } = await import("@/lib/crm/api-catalog");
    expect(mediaUrlToKey(DESTINATION_URL)).toBe(DESTINATION_KEY);
  });

  it("keeps library picks when the API is unavailable", async () => {
    await prepareToken();
    let mediaGets = 0;
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/crm/media")) {
        mediaGets += 1;
        return ok([]);
      }
      throw new Error(`Unexpected request ${url}`);
    });

    await renderField(false);

    // The library picker stays; only device uploads need the API.
    expect(await screen.findByRole("button", { name: "Choose image" })).toBeInTheDocument();
    await waitFor(() => expect(mediaGets).toBe(1));
    expect(screen.queryByRole("button", { name: /upload from device/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Upload image from device")).not.toBeInTheDocument();
  });

  it("shows the API error and keeps the current image when the upload fails", async () => {
    await prepareToken();
    let mediaGets = 0;
    installFakeXhr(() => ({
      status: 400,
      body: {
        success: false,
        error: { code: "VALIDATION_ERROR", message: "File upload validation failed." },
      },
    }));
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/crm/media")) {
        mediaGets += 1;
        return ok([]);
      }
      throw new Error(`Unexpected request ${url}`);
    });

    await renderField(true);

    fireEvent.change(screen.getByLabelText("Upload image from device"), {
      target: { files: [imageFile("kerala.png")] },
    });

    expect(await screen.findByRole("alert")).toHaveTextContent("File upload validation failed.");
    expect(screen.getByTestId("field-value")).toHaveTextContent("");
    expect(screen.queryByRole("img", { name: "Destination" })).not.toBeInTheDocument();
    // Nothing was stored, so the media library isn't reloaded.
    expect(mediaGets).toBe(1);
  });

  it("rejects a file the backend would refuse without sending it", async () => {
    await prepareToken();
    const uploads = installFakeXhr(() => ({ status: 201, body: { success: true, data: null } }));
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/crm/media")) return ok([]);
      throw new Error(`Unexpected request ${url}`);
    });

    await renderField(true);

    fireEvent.change(screen.getByLabelText("Upload image from device"), {
      target: { files: [imageFile("loop.gif", "image/gif")] },
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Only JPEG, PNG and WebP images can be uploaded.",
    );
    expect(uploads).toHaveLength(0);
  });
});

describe("GalleryField device uploads", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.resetModules();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function prepareToken(): Promise<void> {
    const { setTokenProvider } = await import("@/lib/crm/api-client");
    setTokenProvider(async () => "id-token");
  }

  /** Controlled host starting with one library image already in the gallery. */
  async function renderGallery(): Promise<void> {
    const { GalleryField } = await import("@/components/crm/editors");
    function Host() {
      const [gallery, setGallery] = useState<string[]>([EXISTING_URL]);
      return (
        <>
          <GalleryField value={gallery} folder="packages" usingApi onChange={setGallery} />
          <output data-testid="field-value">{gallery.join(" ")}</output>
        </>
      );
    }
    render(<Host />);
  }

  const filenameOf = (upload: FakeUpload): string =>
    new URL(upload.url).searchParams.get("filename") ?? "";

  it("uploads several package gallery images and appends them in order", async () => {
    await prepareToken();
    const media: unknown[] = [];
    const uploads = installFakeXhr((upload) => {
      const record = GALLERY_RECORDS[filenameOf(upload)];
      if (!record) throw new Error(`Unexpected upload ${upload.url}`);
      media.push(record);
      return { status: 201, body: { success: true, data: record } };
    });
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/crm/media")) return ok(media);
      throw new Error(`Unexpected request ${url}`);
    });

    await renderGallery();

    fireEvent.change(screen.getByLabelText("Upload gallery images from device"), {
      target: { files: [imageFile("beach.png"), imageFile("hills.webp", "image/webp")] },
    });

    await waitFor(() => expect(uploads).toHaveLength(2));
    expect(uploads.every((upload) => upload.url.includes("folder=packages"))).toBe(true);

    // The new images join the existing gallery, in the order they were chosen.
    expect(await screen.findByRole("img", { name: "Image 3" })).toHaveAttribute(
      "src",
      GALLERY_RECORDS["hills.webp"]?.url,
    );
    expect(screen.getByRole("img", { name: "Image 1" })).toHaveAttribute("src", EXISTING_URL);
    expect(screen.getByRole("img", { name: "Image 2" })).toHaveAttribute(
      "src",
      GALLERY_RECORDS["beach.png"]?.url,
    );
  });

  it("keeps the images that uploaded when a later file fails", async () => {
    await prepareToken();
    const uploads = installFakeXhr((upload) => {
      if (filenameOf(upload) === "hills.webp") {
        return {
          status: 400,
          body: {
            success: false,
            error: { code: "VALIDATION_ERROR", message: "File upload validation failed." },
          },
        };
      }
      const record = GALLERY_RECORDS[filenameOf(upload)];
      if (!record) throw new Error(`Unexpected upload ${upload.url}`);
      return { status: 201, body: { success: true, data: record } };
    });
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/crm/media")) return ok([GALLERY_RECORDS["beach.png"]]);
      throw new Error(`Unexpected request ${url}`);
    });

    await renderGallery();

    fireEvent.change(screen.getByLabelText("Upload gallery images from device"), {
      target: { files: [imageFile("beach.png"), imageFile("hills.webp", "image/webp")] },
    });

    expect(await screen.findByRole("alert")).toHaveTextContent("File upload validation failed.");
    expect(uploads).toHaveLength(2);
    // The first image is kept instead of being thrown away with the failure.
    expect(await screen.findByRole("img", { name: "Image 2" })).toHaveAttribute(
      "src",
      GALLERY_RECORDS["beach.png"]?.url,
    );
    expect(screen.queryByRole("img", { name: "Image 3" })).not.toBeInTheDocument();
  });
});

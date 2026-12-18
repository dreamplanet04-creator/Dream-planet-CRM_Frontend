import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  API_BASE_URL,
  ApiError,
  apiDelete,
  apiGet,
  apiPatch,
  apiPost,
  apiUpload,
  errorMessage,
  fieldErrors,
  onUnauthorized,
  setTokenProvider,
} from "@/lib/crm/api-client";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** Minimal XMLHttpRequest stand-in so raw uploads can be tested without a server. */
class FakeXMLHttpRequest {
  static instances: FakeXMLHttpRequest[] = [];
  static handler: ((xhr: FakeXMLHttpRequest) => void) | null = null;

  method = "";
  url = "";
  headers: Record<string, string> = {};
  body: unknown = null;
  status = 0;
  responseText = "";
  upload: {
    onprogress:
      ((event: { lengthComputable: boolean; loaded: number; total: number }) => void) | null;
  } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;

  constructor() {
    FakeXMLHttpRequest.instances.push(this);
  }

  open(method: string, url: string): void {
    this.method = method;
    this.url = url;
  }

  setRequestHeader(name: string, value: string): void {
    this.headers[name] = value;
  }

  send(body: unknown): void {
    this.body = body;
    FakeXMLHttpRequest.handler?.(this);
  }

  abort(): void {
    this.onabort?.();
  }
}

describe("api-client", () => {
  const fetchMock = vi.fn<typeof fetch>();
  let tokenCalls: boolean[] = [];

  beforeEach(() => {
    fetchMock.mockReset();
    tokenCalls = [];
    vi.stubGlobal("fetch", fetchMock);
    setTokenProvider(async (forceRefresh) => {
      tokenCalls.push(forceRefresh);
      return forceRefresh ? "refreshed-token" : "id-token";
    });
  });

  afterEach(() => {
    setTokenProvider(null);
    vi.unstubAllGlobals();
  });

  it("unwraps the success envelope and sends the bearer token", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ success: true, data: [{ slug: "kashmir" }] }));

    const data = await apiGet<{ slug: string }[]>("/crm/destinations");

    expect(data).toEqual([{ slug: "kashmir" }]);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`${API_BASE_URL}/crm/destinations`);
    expect(init?.method).toBe("GET");
    expect((init?.headers as Record<string, string>)["Authorization"]).toBe("Bearer id-token");
  });

  it("serialises JSON bodies for writes and omits the body for deletes", async () => {
    fetchMock.mockImplementation(async () =>
      jsonResponse({ success: true, data: { id: "pkg-1" } }),
    );

    await apiPost("/crm/packages", { title: "Kashmir Escape" });
    await apiPatch("/crm/packages/pkg-1", { published: true });
    await apiDelete("/crm/packages/pkg-1");

    const [, postInit] = fetchMock.mock.calls[0]!;
    expect(postInit?.method).toBe("POST");
    expect(postInit?.body).toBe(JSON.stringify({ title: "Kashmir Escape" }));
    expect((postInit?.headers as Record<string, string>)["Content-Type"]).toBe("application/json");

    const [, patchInit] = fetchMock.mock.calls[1]!;
    expect(patchInit?.method).toBe("PATCH");
    expect(patchInit?.body).toBe(JSON.stringify({ published: true }));

    const [, deleteInit] = fetchMock.mock.calls[2]!;
    expect(deleteInit?.method).toBe("DELETE");
    expect(deleteInit?.body).toBeUndefined();
    expect((deleteInit?.headers as Record<string, string>)["Content-Type"]).toBeUndefined();
  });

  it("normalises the error envelope into an ApiError with validation issues", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "Validation failed",
            details: [{ path: "slug", message: "Slug is already taken" }, "ignored"],
          },
        },
        422,
      ),
    );

    const caught = await apiGet("/crm/destinations").catch((error: unknown) => error);

    expect(caught).toBeInstanceOf(ApiError);
    const apiError = caught as ApiError;
    expect(apiError.status).toBe(422);
    expect(apiError.code).toBe("VALIDATION_ERROR");
    expect(apiError.message).toBe("Validation failed");
    expect(apiError.issues).toEqual([{ path: "slug", message: "Slug is already taken" }]);
  });

  it("falls back to a status-based message when the error body is empty", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 503 }));

    const caught = await apiGet("/crm/packages").catch((error: unknown) => error);

    expect(caught).toBeInstanceOf(ApiError);
    const apiError = caught as ApiError;
    expect(apiError.status).toBe(503);
    expect(apiError.code).toBe("INTERNAL_ERROR");
    expect(apiError.message).toMatch(/hit an error/i);
  });

  it("refreshes the token once on 401 and retries the request", async () => {
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse(
          { success: false, error: { code: "UNAUTHENTICATED", message: "Expired" } },
          401,
        ),
      )
      .mockResolvedValueOnce(jsonResponse({ success: true, data: { ok: true } }));

    const data = await apiGet<{ ok: boolean }>("/crm/me");

    expect(data).toEqual({ ok: true });
    expect(tokenCalls).toEqual([false, true]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [, retryInit] = fetchMock.mock.calls[1]!;
    expect((retryInit?.headers as Record<string, string>)["Authorization"]).toBe(
      "Bearer refreshed-token",
    );
  });

  it("stops after one refresh retry when the refreshed token is rejected too", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ success: false, error: { code: "UNAUTHENTICATED", message: "Expired" } }, 401),
    );
    const listener = vi.fn();
    const unsubscribe = onUnauthorized(listener);

    const caught = await apiGet("/crm/destinations").catch((error: unknown) => error);

    unsubscribe();
    expect(caught).toBeInstanceOf(ApiError);
    expect((caught as ApiError).status).toBe(401);
    expect(tokenCalls).toEqual([false, true]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("retries once even when Firebase returns the same cached token", async () => {
    setTokenProvider(async () => "same-token");
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse(
          { success: false, error: { code: "UNAUTHENTICATED", message: "Expired" } },
          401,
        ),
      )
      .mockResolvedValueOnce(jsonResponse({ success: true, data: { ok: true } }));

    const data = await apiGet<{ ok: boolean }>("/crm/me");

    expect(data).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("reports token lookup failures as TOKEN_ERROR instead of an expired session", async () => {
    setTokenProvider(async () => {
      throw new Error("Firebase offline");
    });
    const listener = vi.fn();
    const unsubscribe = onUnauthorized(listener);

    const caught = await apiGet("/crm/me").catch((error: unknown) => error);

    unsubscribe();
    expect(caught).toBeInstanceOf(ApiError);
    const apiError = caught as ApiError;
    expect(apiError.status).toBeNull();
    expect(apiError.code).toBe("TOKEN_ERROR");
    expect(apiError.message).toContain("Firebase offline");
    expect(listener).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("notifies listeners and throws UNAUTHENTICATED when there is no token", async () => {
    setTokenProvider(async () => null);
    const listener = vi.fn();
    const unsubscribe = onUnauthorized(listener);

    const caught = await apiGet("/crm/me").catch((error: unknown) => error);

    unsubscribe();
    expect(caught).toBeInstanceOf(ApiError);
    expect((caught as ApiError).status).toBe(401);
    expect((caught as ApiError).code).toBe("UNAUTHENTICATED");
    expect(listener).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("wraps network failures in a NETWORK_ERROR ApiError", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));

    const caught = await apiGet("/crm/destinations").catch((error: unknown) => error);

    expect(caught).toBeInstanceOf(ApiError);
    expect((caught as ApiError).status).toBeNull();
    expect((caught as ApiError).code).toBe("NETWORK_ERROR");
    expect((caught as ApiError).message).toContain(API_BASE_URL);
  });

  describe("apiUpload", () => {
    beforeEach(() => {
      FakeXMLHttpRequest.instances = [];
      FakeXMLHttpRequest.handler = null;
      vi.stubGlobal("XMLHttpRequest", FakeXMLHttpRequest);
    });

    it("sends raw bytes with progress and retries once after a 401", async () => {
      FakeXMLHttpRequest.handler = (xhr) => {
        xhr.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 2 });
        if (xhr.headers["Authorization"] === "Bearer id-token") {
          xhr.status = 401;
          xhr.responseText = JSON.stringify({
            success: false,
            error: { code: "UNAUTHENTICATED", message: "Expired" },
          });
        } else {
          xhr.status = 201;
          xhr.responseText = JSON.stringify({
            success: true,
            data: { key: "destinations-photo-1a2b3c4d", url: "https://cdn.test/photo.png" },
          });
        }
        xhr.onload?.();
      };
      const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "photo.png", {
        type: "image/png",
      });
      const progress: number[] = [];

      const data = await apiUpload<{ key: string }>("/crm/media/uploads", file, {
        query: { kind: "image", folder: "destinations", filename: "photo.png" },
        onProgress: (percent) => progress.push(percent),
      });

      expect(data.key).toBe("destinations-photo-1a2b3c4d");
      expect(tokenCalls).toEqual([false, true]);
      expect(progress).toEqual([50, 50]);
      expect(FakeXMLHttpRequest.instances).toHaveLength(2);
      const first = FakeXMLHttpRequest.instances[0]!;
      expect(first.method).toBe("POST");
      expect(first.url).toBe(
        `${API_BASE_URL}/crm/media/uploads?kind=image&folder=destinations&filename=photo.png`,
      );
      expect(first.headers["Authorization"]).toBe("Bearer id-token");
      expect(first.headers["Content-Type"]).toBe("image/png");
      expect(first.body).toBe(file);
      const retry = FakeXMLHttpRequest.instances[1]!;
      expect(retry.headers["Authorization"]).toBe("Bearer refreshed-token");
    });

    it("maps upload error envelopes into ApiError with validation issues", async () => {
      FakeXMLHttpRequest.handler = (xhr) => {
        xhr.status = 400;
        xhr.responseText = JSON.stringify({
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "File upload validation failed.",
            details: [{ path: "file", message: "The contents do not match." }],
          },
        });
        xhr.onload?.();
      };
      const file = new File(["not-a-png"], "photo.png", { type: "image/png" });

      const caught = await apiUpload("/crm/media/uploads", file).catch((error: unknown) => error);

      expect(caught).toBeInstanceOf(ApiError);
      const apiError = caught as ApiError;
      expect(apiError.status).toBe(400);
      expect(apiError.code).toBe("VALIDATION_ERROR");
      expect(apiError.issues).toEqual([{ path: "file", message: "The contents do not match." }]);
    });
  });

  describe("error helpers", () => {
    it("splits validation issues into fields plus form leftovers", () => {
      const error = new ApiError(422, "VALIDATION_ERROR", "Validation failed", [
        { path: "published", message: "Must be a boolean" },
        { path: "slug", message: "Slug is required" },
        { path: "name", message: "Name is required" },
      ]);

      const result = fieldErrors(error, ["slug", "status"], { published: "status" });

      expect(result.fields).toEqual({ status: "Must be a boolean", slug: "Slug is required" });
      expect(result.form).toBe("Name is required");
    });

    it("uses the error message as the form error when no field matches", () => {
      const error = new ApiError(409, "CONFLICT", "A package with that slug already exists");

      expect(fieldErrors(error, ["slug", "title"])).toEqual({
        fields: {},
        form: "A package with that slug already exists",
      });
    });

    it("falls back to a generic message for unknown failures", () => {
      expect(errorMessage(new Error("Boom"))).toBe("Boom");
      expect(errorMessage("nope")).toBe("Something went wrong. Please try again.");
    });
  });
});

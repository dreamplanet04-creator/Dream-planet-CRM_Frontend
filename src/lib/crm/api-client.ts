/**
 * Fetch wrapper for the Dream-Planet backend API.
 *
 * - Base URL comes from `VITE_API_BASE_URL` (defaults to the local dev server).
 * - Every request carries the current Firebase ID token as a bearer token.
 * - The backend always answers `{ success: true, data }` or
 *   `{ success: false, error: { code, message, details? } }`; both shapes and
 *   network failures are normalised into `ApiError`.
 * - A `401` triggers one forced token refresh + retry, then notifies the auth
 *   layer so the UI can send the user back to `/login`. The retry runs at most
 *   once per request.
 * - Failures to obtain an ID token (Firebase/network problems) are reported as
 *   `TOKEN_ERROR` instead of being treated as an expired session.
 */

const env = import.meta.env as Record<string, string | undefined>;

const configuredBaseUrl = (env["VITE_API_BASE_URL"] ?? "").trim();

export const API_BASE_URL = (configuredBaseUrl || "http://localhost:5000/api").replace(/\/+$/, "");

export interface ValidationIssue {
  path: string;
  message: string;
}

export class ApiError extends Error {
  /** HTTP status, or `null` when the request never reached the server. */
  readonly status: number | null;
  /** Backend error code (`VALIDATION_ERROR`, `FORBIDDEN`, ...) or a client-side fallback. */
  readonly code: string;
  readonly details: unknown;

  constructor(status: number | null, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }

  /** Validation issues from `error.details`, when the backend sent them. */
  get issues(): ValidationIssue[] {
    return parseIssues(this.details);
  }
}

export function parseIssues(details: unknown): ValidationIssue[] {
  if (!Array.isArray(details)) return [];
  const issues: ValidationIssue[] = [];
  for (const item of details) {
    if (typeof item !== "object" || item === null) continue;
    const record = item as Record<string, unknown>;
    const path = record["path"];
    const message = record["message"];
    if (typeof path === "string" && typeof message === "string") issues.push({ path, message });
  }
  return issues;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return "Something went wrong. Please try again.";
}

/**
 * Splits a caught API error into per-field messages (keyed by form field name)
 * and a form-level message. Unknown validation paths fall back to form level.
 */
export function fieldErrors(
  error: unknown,
  knownFields: readonly string[],
  aliases: Record<string, string> = {},
): { fields: Record<string, string>; form: string | null } {
  if (!(error instanceof ApiError)) return { fields: {}, form: errorMessage(error) };
  const fields: Record<string, string> = {};
  const leftover: string[] = [];
  for (const issue of error.issues) {
    const key = aliases[issue.path] ?? issue.path;
    if (knownFields.includes(key) && !(key in fields)) fields[key] = issue.message;
    else leftover.push(issue.message);
  }
  const fieldCount = Object.keys(fields).length;
  if (fieldCount === 0) {
    const form = leftover.length > 0 ? leftover.join(" ") : error.message;
    return { fields, form };
  }
  return { fields, form: leftover.length > 0 ? leftover.join(" ") : null };
}

type TokenProvider = (forceRefresh: boolean) => Promise<string | null>;

let tokenProvider: TokenProvider | null = null;
const unauthorizedListeners = new Set<() => void>();

/** Registered by the auth module so requests can read the live Firebase session. */
export function setTokenProvider(provider: TokenProvider | null): void {
  tokenProvider = provider;
}

export function onUnauthorized(listener: () => void): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

function notifyUnauthorized(): void {
  for (const listener of unauthorizedListeners) listener();
}

type ApiMethod = "GET" | "POST" | "PATCH" | "DELETE";

export interface ApiRequestOptions {
  method?: ApiMethod;
  body?: unknown;
  /** Explicit ID token for requests made before a session exists (sign-in check). */
  token?: string;
  signal?: AbortSignal;
}

interface ApiPayload {
  success?: boolean;
  data?: unknown;
  error?: { code?: unknown; message?: unknown; details?: unknown };
}

function buildInit(token: string, options: ApiRequestOptions): RequestInit {
  const headers: Record<string, string> = {
    Accept: "application/json",
    Authorization: `Bearer ${token}`,
  };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  const init: RequestInit = { method: options.method ?? "GET", headers };
  if (options.body !== undefined) init.body = JSON.stringify(options.body);
  if (options.signal) init.signal = options.signal;
  return init;
}

function apiUrl(path: string, query?: Record<string, string>): string {
  const url = path.startsWith("http")
    ? path
    : `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
  if (!query) return url;
  const search = new URLSearchParams(query).toString();
  return search ? `${url}?${search}` : url;
}

async function send(path: string, token: string, options: ApiRequestOptions): Promise<Response> {
  const url = apiUrl(path);
  try {
    return await fetch(url, buildInit(token, options));
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiError(null, "ABORTED", "The request was cancelled.");
    }
    throw new ApiError(
      null,
      "NETWORK_ERROR",
      `Can't reach the Dream Planet API at ${API_BASE_URL}. Check your connection and try again.`,
    );
  }
}

function parsePayload(text: string): ApiPayload {
  if (!text.trim()) return {};
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      return parsed as ApiPayload;
    }
    return {};
  } catch {
    return {};
  }
}

async function readPayload(response: Response): Promise<ApiPayload> {
  let text = "";
  try {
    text = await response.text();
  } catch {
    return {};
  }
  return parsePayload(text);
}

function fallbackMessage(status: number): string {
  if (status === 400) return "The request was rejected. Check the values and try again.";
  if (status === 401) return "Your session has expired. Sign in again to continue.";
  if (status === 403) return "This account isn't allowed to perform that action.";
  if (status === 404) return "That record no longer exists. Refresh and try again.";
  if (status === 409) return "That value is already in use.";
  if (status >= 500) return "The Dream Planet API hit an error. Please try again.";
  return `The Dream Planet API returned an unexpected response (${status}).`;
}

function fallbackCode(status: number): string {
  if (status === 401) return "UNAUTHENTICATED";
  if (status === 403) return "FORBIDDEN";
  if (status === 404) return "NOT_FOUND";
  if (status === 409) return "CONFLICT";
  if (status === 400) return "BAD_REQUEST";
  if (status >= 500) return "INTERNAL_ERROR";
  return "BAD_RESPONSE";
}

function toApiError(status: number, payload: ApiPayload): ApiError {
  const rawError = payload.error;
  const code = typeof rawError?.code === "string" ? rawError.code : fallbackCode(status);
  const message =
    typeof rawError?.message === "string" && rawError.message.trim()
      ? rawError.message
      : fallbackMessage(status);
  return new ApiError(status, code, message, rawError?.details);
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const explicitToken = options.token;
  let token: string | null;

  if (explicitToken !== undefined) {
    token = explicitToken;
  } else if (tokenProvider) {
    try {
      token = await tokenProvider(false);
    } catch (error) {
      // Firebase couldn't produce an ID token (network/auth SDK problem). That is
      // not an expired API session, so don't notify listeners or fake a 401.
      throw new ApiError(
        null,
        "TOKEN_ERROR",
        `Couldn't get your sign-in token: ${errorMessage(error)}`,
      );
    }
  } else {
    token = null;
  }

  if (!token) {
    if (explicitToken === undefined) notifyUnauthorized();
    throw new ApiError(401, "UNAUTHENTICATED", fallbackMessage(401));
  }

  let response = await send(path, token, options);

  if (response.status === 401 && explicitToken === undefined && tokenProvider) {
    // The ID token may have expired: refresh once and retry the request once.
    let refreshed: string | null = null;
    try {
      refreshed = await tokenProvider(true);
    } catch {
      refreshed = null;
    }
    if (refreshed) {
      token = refreshed;
      response = await send(path, token, options);
    }
  }

  const payload = await readPayload(response);
  if (response.ok && payload.success === true) return payload.data as T;

  const error = toApiError(response.status, payload);
  if (error.status === 401 && explicitToken === undefined) notifyUnauthorized();
  throw error;
}

export function apiGet<T>(
  path: string,
  options: Omit<ApiRequestOptions, "method" | "body"> = {},
): Promise<T> {
  return apiRequest<T>(path, { ...options, method: "GET" });
}

export function apiPost<T>(
  path: string,
  body: unknown,
  options: Omit<ApiRequestOptions, "method"> = {},
): Promise<T> {
  return apiRequest<T>(path, { ...options, method: "POST", body });
}

export function apiPatch<T>(
  path: string,
  body: unknown,
  options: Omit<ApiRequestOptions, "method"> = {},
): Promise<T> {
  return apiRequest<T>(path, { ...options, method: "PATCH", body });
}

export function apiDelete<T>(
  path: string,
  options: Omit<ApiRequestOptions, "method" | "body"> = {},
): Promise<T> {
  return apiRequest<T>(path, { ...options, method: "DELETE" });
}

export interface ApiUploadOptions {
  /** Query parameters validated by the backend upload endpoint. */
  query?: Record<string, string>;
  /** Receives upload progress as a percentage (0–100) while the bytes are sent. */
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

interface UploadResponse {
  status: number;
  payload: ApiPayload;
}

function xhrUpload(
  url: string,
  token: string,
  file: Blob,
  options: ApiUploadOptions,
): Promise<UploadResponse> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.setRequestHeader("Accept", "application/json");
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    if (file.type) xhr.setRequestHeader("Content-Type", file.type);

    if (options.signal?.aborted) {
      reject(new ApiError(null, "ABORTED", "The request was cancelled."));
      return;
    }

    const abort = () => xhr.abort();
    const cleanup = () => options.signal?.removeEventListener("abort", abort);
    options.signal?.addEventListener("abort", abort, { once: true });

    if (options.onProgress) {
      const onProgress = options.onProgress;
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
        }
      };
    }

    xhr.onload = () => {
      cleanup();
      resolve({ status: xhr.status, payload: parsePayload(xhr.responseText) });
    };
    xhr.onerror = () => {
      cleanup();
      reject(
        new ApiError(
          null,
          "NETWORK_ERROR",
          `Can't reach the Dream Planet API at ${API_BASE_URL}. Check your connection and try again.`,
        ),
      );
    };
    xhr.onabort = () => {
      cleanup();
      reject(new ApiError(null, "ABORTED", "The request was cancelled."));
    };
    xhr.send(file);
  });
}

/**
 * Uploads raw file bytes (image or PDF) to an authenticated backend endpoint.
 * Uses XMLHttpRequest so callers get progress events; the file is sent as the
 * request body and never converted to base64 or stored in browser storage.
 */
export async function apiUpload<T>(
  path: string,
  file: Blob,
  options: ApiUploadOptions = {},
): Promise<T> {
  if (!tokenProvider) {
    notifyUnauthorized();
    throw new ApiError(401, "UNAUTHENTICATED", fallbackMessage(401));
  }

  let token: string | null;
  try {
    token = await tokenProvider(false);
  } catch (error) {
    throw new ApiError(
      null,
      "TOKEN_ERROR",
      `Couldn't get your sign-in token: ${errorMessage(error)}`,
    );
  }
  if (!token) {
    notifyUnauthorized();
    throw new ApiError(401, "UNAUTHENTICATED", fallbackMessage(401));
  }

  const url = apiUrl(path, options.query);
  let response = await xhrUpload(url, token, file, options);

  if (response.status === 401) {
    // The ID token may have expired: refresh once and retry the upload once.
    let refreshed: string | null = null;
    try {
      refreshed = await tokenProvider(true);
    } catch {
      refreshed = null;
    }
    if (refreshed) response = await xhrUpload(url, refreshed, file, options);
  }

  if (response.status >= 200 && response.status < 300 && response.payload.success === true) {
    return response.payload.data as T;
  }

  const error = toApiError(response.status, response.payload);
  if (error.status === 401) notifyUnauthorized();
  throw error;
}

import { useSyncExternalStore } from "react";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User,
} from "firebase/auth";

import { getFirebaseAuth, isFirebaseConfigured } from "../firebase/client";
import {
  ApiError,
  apiRequest,
  errorMessage,
  onUnauthorized,
  setTokenProvider,
} from "./api-client";

/**
 * CRM authentication.
 *
 * When Firebase is configured (`VITE_FIREBASE_*` present) this uses Firebase
 * email/password sign-in and verifies admin access against `GET /crm/me`
 * before exposing a session. Without Firebase config the CRM keeps its
 * original local demo login so the frontend still runs standalone.
 */

const SESSION_KEY = "dream-planet-crm:session";

export const DEMO_ADMIN = {
  name: "Demo Administrator",
  email: "admin@dreamplanettravel.in",
  password: "dreamplanet-demo",
  role: "Administrator",
} as const;

export const ADMIN_ACCESS_DENIED =
  "This account isn't a Dream Planet administrator. Ask an administrator to grant access, then try again.";
export const SESSION_EXPIRED_NOTICE = "Your session has expired. Sign in again to continue.";

export interface Session {
  name: string;
  email: string;
  role: string;
}

export type SignInResult = { ok: true; session: Session } | { ok: false; error: string };

let snapshot: Session | null = null;
let ready = false;
let readyPromise: Promise<Session | null> | null = null;
let readyResolve: ((session: Session | null) => void) | null = null;
let started = false;
let signingIn = false;
let authNotice: string | null = null;
const listeners = new Set<() => void>();
const sessionEndedListeners = new Set<() => void>();

/** Refresh an ID token slightly before it expires so requests never carry a stale token. */
const TOKEN_EXPIRY_SKEW_MS = 60_000;

function emit(): void {
  for (const listener of listeners) listener();
}

function setSnapshot(next: Session | null): void {
  if (snapshot === next) return;
  const previous = snapshot;
  snapshot = next;
  emit();
  if (previous && !next) {
    for (const listener of sessionEndedListeners) listener();
  }
}

/** Runs after a signed-in session ends (sign-out or an unrecoverable 401). */
export function onSessionEnded(listener: () => void): () => void {
  sessionEndedListeners.add(listener);
  return () => {
    sessionEndedListeners.delete(listener);
  };
}

function markReady(): void {
  if (ready) return;
  ready = true;
  readyResolve?.(snapshot);
  readyResolve = null;
}

/** True when the CRM talks to Firebase Auth instead of the local demo login. */
export function isFirebaseAuthEnabled(): boolean {
  return isFirebaseConfigured();
}

/** Session data currently displayed to the user. */
export function getSession(): Session | null {
  return snapshot;
}

/** One-shot notice produced by the auth layer (e.g. admin access denied). */
export function takeAuthNotice(): string | null {
  const notice = authNotice;
  authNotice = null;
  return notice;
}

function readDemoSession(): Session | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const record = parsed as Record<string, unknown>;
    const name = typeof record["name"] === "string" ? record["name"] : "";
    const email = typeof record["email"] === "string" ? record["email"] : "";
    const role = typeof record["role"] === "string" ? record["role"] : "";
    if (!name || !email) return null;
    return { name, email, role: role || DEMO_ADMIN.role };
  } catch {
    return null;
  }
}

function toSession(user: User): Session {
  const email = user.email ?? "";
  const localPart = email.split("@")[0] ?? "";
  const name = user.displayName?.trim() || localPart || "Administrator";
  return { name, email, role: DEMO_ADMIN.role };
}

/** Reads the `exp` claim (milliseconds) from a Firebase ID token, or null when unreadable. */
function tokenExpiresAt(token: string): number | null {
  const segment = token.split(".")[1];
  if (!segment) return null;
  try {
    const normalized = segment.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    const payload: unknown = JSON.parse(atob(padded));
    if (typeof payload !== "object" || payload === null) return null;
    const exp = (payload as { exp?: unknown }).exp;
    return typeof exp === "number" ? exp * 1000 : null;
  } catch {
    return null;
  }
}

function tokenNeedsRefresh(token: string): boolean {
  const expiresAt = tokenExpiresAt(token);
  return expiresAt === null || Date.now() + TOKEN_EXPIRY_SKEW_MS >= expiresAt;
}

function registerFirebaseTokenProvider(): void {
  setTokenProvider(async (forceRefresh = false) => {
    const auth = getFirebaseAuth();
    const user = auth?.currentUser;
    if (!user) return null;
    // Let Firebase errors propagate so the API client can report them instead of
    // mistaking them for an expired session.
    const token = await user.getIdToken(forceRefresh);
    if (!forceRefresh && tokenNeedsRefresh(token)) {
      // The SDK handed back a cached token that is expired (or about to be):
      // fetch a fresh one with getIdToken(true) rather than reusing it.
      return await user.getIdToken(true);
    }
    return token;
  });
}

function ensureStarted(): void {
  if (started) return;
  started = true;

  const auth = getFirebaseAuth();
  if (!auth) {
    const existing = readDemoSession();
    snapshot = existing;
    readyPromise = Promise.resolve(existing);
    emit();
    return;
  }

  registerFirebaseTokenProvider();
  // The API client reports 401s that survive a token refresh; drop the session so
  // the CRM shell can send the user back to the sign-in screen.
  onUnauthorized(() => {
    if (!snapshot) return;
    authNotice = SESSION_EXPIRED_NOTICE;
    const currentAuth = getFirebaseAuth();
    if (currentAuth) void firebaseSignOut(currentAuth).catch(() => undefined);
    setSnapshot(null);
  });
  readyPromise = new Promise<Session | null>((resolve) => {
    readyResolve = resolve;
  });
  onAuthStateChanged(auth, (user) => {
    void handleFirebaseUser(user);
  });
}

async function handleFirebaseUser(user: User | null): Promise<void> {
  // `signIn` drives the session transition itself for sign-in attempts.
  if (signingIn) {
    markReady();
    return;
  }

  if (!user) {
    setSnapshot(null);
    markReady();
    return;
  }

  try {
    // Goes through the token provider, so an expired or rejected ID token is
    // refreshed and the request retried once before the session is dropped.
    await apiRequest<unknown>("/crm/me");
    // The user may have signed out while the admin check was in flight.
    if (getFirebaseAuth()?.currentUser !== user) {
      markReady();
      return;
    }
    setSnapshot(toSession(user));
  } catch (error) {
    const auth = getFirebaseAuth();
    if (error instanceof ApiError && error.status === 403) {
      authNotice = ADMIN_ACCESS_DENIED;
      if (auth) await firebaseSignOut(auth).catch(() => undefined);
    } else if (error instanceof ApiError && error.status === 401) {
      authNotice = SESSION_EXPIRED_NOTICE;
      if (auth) await firebaseSignOut(auth).catch(() => undefined);
    } else {
      authNotice = `Couldn't verify your admin access: ${errorMessage(error)}`;
    }
    setSnapshot(null);
  }
  markReady();
}

/** Resolves once the initial auth state has been checked (or immediately in demo mode). */
export function waitForSession(): Promise<Session | null> {
  ensureStarted();
  // Once the initial check has finished, always report the live session. Returning
  // the first resolved promise here would keep a stale session after sign-out (and
  // a stale `null` after sign-in) for every route guard.
  if (ready) return Promise.resolve(snapshot);
  return readyPromise ?? Promise.resolve(snapshot);
}

function readFirebaseErrorCode(error: unknown): string {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code: unknown }).code;
    if (typeof code === "string") return code;
  }
  return "";
}

export const FIREBASE_AUTH_MESSAGES: Record<string, string> = {
  "auth/invalid-credential": "Email or password is incorrect.",
  "auth/wrong-password": "Email or password is incorrect.",
  "auth/user-not-found": "Email or password is incorrect.",
  "auth/invalid-email": "Email or password is incorrect.",
  "auth/missing-password": "Enter your password.",
  "auth/user-disabled": "This account has been disabled. Contact a Dream Planet administrator.",
  "auth/too-many-requests": "Too many sign-in attempts. Please wait a few minutes and try again.",
  "auth/network-request-failed":
    "Can't reach Firebase to sign in. Check your internet connection and try again.",
  "auth/operation-not-allowed":
    "Email and password sign-in isn't enabled for this Firebase project.",
  "auth/unauthorized-domain":
    "This domain isn't allowed for Firebase sign-in. Add it in the Firebase console.",
  "auth/invalid-api-key":
    "The Firebase settings for this CRM are invalid. Check the VITE_FIREBASE_* values.",
  "auth/api-key-not-valid.-please-pass-a-valid-api-key.":
    "The Firebase settings for this CRM are invalid. Check the VITE_FIREBASE_* values.",
};

export function firebaseAuthErrorMessage(code: string): string {
  return FIREBASE_AUTH_MESSAGES[code] ?? "Sign-in failed. Please try again.";
}

function demoSignIn(email: string, password: string): SignInResult {
  if (email.trim().toLowerCase() !== DEMO_ADMIN.email || password !== DEMO_ADMIN.password) {
    return { ok: false, error: "Those details don't match the demo account shown below." };
  }
  const session: Session = {
    name: DEMO_ADMIN.name,
    email: DEMO_ADMIN.email,
    role: DEMO_ADMIN.role,
  };
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    return { ok: false, error: "This browser is blocking storage, so the demo can't sign you in." };
  }
  setSnapshot(session);
  markReady();
  return { ok: true, session };
}

export async function signIn(email: string, password: string): Promise<SignInResult> {
  ensureStarted();
  const auth = getFirebaseAuth();
  if (!auth) return demoSignIn(email, password);

  signingIn = true;
  try {
    const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
    try {
      // Verifies the `admins/{uid}` grant on the backend before opening the CRM.
      // The token provider refreshes an expired/rejected ID token once and retries.
      await apiRequest<unknown>("/crm/me");
    } catch (error) {
      await firebaseSignOut(auth).catch(() => undefined);
      if (error instanceof ApiError && error.status === 403) {
        return { ok: false, error: ADMIN_ACCESS_DENIED };
      }
      if (error instanceof ApiError && error.status === 401) {
        return { ok: false, error: "Sign-in couldn't be verified. Please try again." };
      }
      return { ok: false, error: errorMessage(error) };
    }
    const session = toSession(credential.user);
    authNotice = null;
    setSnapshot(session);
    markReady();
    return { ok: true, session };
  } catch (error) {
    markReady();
    return { ok: false, error: firebaseAuthErrorMessage(readFirebaseErrorCode(error)) };
  } finally {
    signingIn = false;
  }
}

/**
 * Signs out of Firebase (or clears the demo session) and then drops every CRM
 * session value. Errors from Firebase are rethrown so the UI does not pretend the
 * user signed out while their Firebase session is still active.
 */
export async function signOut(): Promise<void> {
  ensureStarted();
  const auth = getFirebaseAuth();
  if (auth) {
    try {
      await firebaseSignOut(auth);
    } catch (error) {
      throw new Error(
        `Couldn't sign out of Firebase, so the session is still active. ${errorMessage(error)}`,
      );
    }
  } else {
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch {
      throw new Error(
        "This browser is blocking storage, so the demo session couldn't be cleared.",
      );
    }
  }
  authNotice = null;
  setSnapshot(null);
  markReady();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  ensureStarted();
  if (typeof window === "undefined") {
    return () => {
      listeners.delete(listener);
    };
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key !== SESSION_KEY) return;
    if (getFirebaseAuth()) return;
    setSnapshot(readDemoSession());
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** Reactive session for CRM screens; `null` while signed out. */
export function useSession(): Session | null {
  return useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => null,
  );
}


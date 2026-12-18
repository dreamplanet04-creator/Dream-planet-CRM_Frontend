import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type FakeUser = {
  uid: string;
  email: string | null;
  displayName: string | null;
  getIdToken: ReturnType<typeof vi.fn>;
};

type AuthListener = (user: FakeUser | null) => void;

const firebase = vi.hoisted(() => {
  const listeners = new Set<AuthListener>();
  const auth: { currentUser: FakeUser | null } = { currentUser: null };
  const signOut = vi.fn(async () => {
    auth.currentUser = null;
    for (const listener of [...listeners]) listener(null);
  });
  return { auth, listeners, signOut };
});

vi.mock("@/lib/firebase/client", () => ({
  getFirebaseAuth: () => firebase.auth,
  isFirebaseConfigured: () => true,
}));

vi.mock("firebase/auth", () => ({
  onAuthStateChanged: (_auth: unknown, listener: AuthListener) => {
    firebase.listeners.add(listener);
    queueMicrotask(() => listener(firebase.auth.currentUser));
    return () => firebase.listeners.delete(listener);
  },
  signInWithEmailAndPassword: vi.fn(),
  signOut: firebase.signOut,
}));

function encodeSegment(value: unknown): string {
  return btoa(JSON.stringify(value)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function makeJwt(expiresInSeconds: number): string {
  const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
  return `${encodeSegment({ alg: "none", typ: "JWT" })}.${encodeSegment({ exp })}.signature`;
}

function makeUser(idToken: string, freshToken = idToken): FakeUser {
  const getIdToken = vi.fn(async (forceRefresh?: boolean) => (forceRefresh ? freshToken : idToken));
  return {
    uid: "admin-1",
    email: "admin@dreamplanettravel.in",
    displayName: "Admin",
    getIdToken,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const CRM_ME = { uid: "admin-1", email: "admin@dreamplanettravel.in" };

describe("CRM auth (Firebase mode)", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.resetModules();
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(jsonResponse({ success: true, data: CRM_ME }));
    vi.stubGlobal("fetch", fetchMock);
    firebase.listeners.clear();
    firebase.auth.currentUser = null;
    firebase.signOut.mockClear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("restores the persisted user through /crm/me and exposes the session", async () => {
    const token = makeJwt(3600);
    firebase.auth.currentUser = makeUser(token);
    const auth = await import("@/lib/crm/auth");
    const { API_BASE_URL } = await import("@/lib/crm/api-client");

    await expect(auth.waitForSession()).resolves.toEqual({
      name: "Admin",
      email: "admin@dreamplanettravel.in",
      role: "Administrator",
    });
    expect(auth.getSession()?.email).toBe("admin@dreamplanettravel.in");

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`${API_BASE_URL}/crm/me`);
    expect((init?.headers as Record<string, string>)["Authorization"]).toBe(`Bearer ${token}`);
  });

  it("forces a fresh ID token when Firebase hands back an expired cached token", async () => {
    const expired = makeJwt(-60);
    const fresh = makeJwt(3600);
    const user = makeUser(expired, fresh);
    firebase.auth.currentUser = user;
    const auth = await import("@/lib/crm/auth");

    await auth.waitForSession();

    expect(user.getIdToken).toHaveBeenCalledWith(false);
    expect(user.getIdToken).toHaveBeenCalledWith(true);
    const [, init] = fetchMock.mock.calls[0]!;
    expect((init?.headers as Record<string, string>)["Authorization"]).toBe(`Bearer ${fresh}`);
  });

  it("signs out through Firebase and clears the session for later route guards", async () => {
    firebase.auth.currentUser = makeUser(makeJwt(3600));
    const auth = await import("@/lib/crm/auth");
    await auth.waitForSession();
    expect(auth.getSession()).not.toBeNull();

    await auth.signOut();

    expect(firebase.signOut).toHaveBeenCalledWith(firebase.auth);
    expect(auth.getSession()).toBeNull();
    // Regression: waitForSession used to keep returning the first restored session.
    await expect(auth.waitForSession()).resolves.toBeNull();
  });

  it("keeps the session and reports the error when Firebase sign out fails", async () => {
    firebase.auth.currentUser = makeUser(makeJwt(3600));
    const auth = await import("@/lib/crm/auth");
    await auth.waitForSession();
    firebase.signOut.mockRejectedValueOnce(new Error("network down"));

    await expect(auth.signOut()).rejects.toThrow(/Couldn't sign out of Firebase/);
    expect(auth.getSession()).not.toBeNull();
  });

  it("reports an expired session when /crm/me keeps answering 401", async () => {
    firebase.auth.currentUser = makeUser(makeJwt(3600));
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          success: false,
          error: { code: "UNAUTHENTICATED", message: "Authentication token has expired." },
        },
        401,
      ),
    );
    const auth = await import("@/lib/crm/auth");

    await expect(auth.waitForSession()).resolves.toBeNull();

    expect(auth.getSession()).toBeNull();
    expect(auth.takeAuthNotice()).toBe("Your session has expired. Sign in again to continue.");
    expect(firebase.signOut).toHaveBeenCalledWith(firebase.auth);
    // First 401 + one forced-refresh retry, never an infinite loop.
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

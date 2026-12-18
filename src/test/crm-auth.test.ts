import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  DEMO_ADMIN,
  getSession,
  isFirebaseAuthEnabled,
  signIn,
  signOut,
  takeAuthNotice,
  waitForSession,
} from "@/lib/crm/auth";

const SESSION_KEY = "dream-planet-crm:session";

describe("CRM auth (demo mode)", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("reports Firebase as disabled when the VITE_FIREBASE_* vars are missing", () => {
    expect(isFirebaseAuthEnabled()).toBe(false);
  });

  it("starts signed out when nothing is stored", async () => {
    await expect(waitForSession()).resolves.toBeNull();
    expect(getSession()).toBeNull();
    expect(takeAuthNotice()).toBeNull();
  });

  it("rejects credentials that don't match the demo account", async () => {
    const result = await signIn("someone@example.com", "wrong-password");

    expect(result.ok).toBe(false);
    expect(getSession()).toBeNull();
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
  });

  it("signs in with the demo account and persists the session", async () => {
    const result = await signIn(DEMO_ADMIN.email, DEMO_ADMIN.password);

    expect(result).toEqual({
      ok: true,
      session: { name: DEMO_ADMIN.name, email: DEMO_ADMIN.email, role: DEMO_ADMIN.role },
    });
    expect(getSession()).toEqual({
      name: DEMO_ADMIN.name,
      email: DEMO_ADMIN.email,
      role: DEMO_ADMIN.role,
    });
    const stored = JSON.parse(localStorage.getItem(SESSION_KEY) ?? "null") as {
      email?: string;
    } | null;
    expect(stored?.email).toBe(DEMO_ADMIN.email);
  });

  it("restores a stored session on reload and clears it on sign out", async () => {
    localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ name: DEMO_ADMIN.name, email: DEMO_ADMIN.email, role: DEMO_ADMIN.role }),
    );

    vi.resetModules();
    const reloaded = await import("@/lib/crm/auth");

    await expect(reloaded.waitForSession()).resolves.toEqual({
      name: DEMO_ADMIN.name,
      email: DEMO_ADMIN.email,
      role: DEMO_ADMIN.role,
    });

    await reloaded.signOut();

    expect(reloaded.getSession()).toBeNull();
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
  });
});

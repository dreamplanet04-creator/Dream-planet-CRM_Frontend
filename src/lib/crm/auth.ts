// Demo-only sign-in. There is no server, no password check worth the name and no security:
// the "session" is a flag in browser storage. A real backend replaces these three functions.
const SESSION_KEY = "dream-planet-crm:session";

export const DEMO_ADMIN = {
  name: "Demo Administrator",
  email: "admin@dreamplanettravel.in",
  password: "dreamplanet-demo",
  role: "Administrator",
} as const;

export interface Session {
  name: string;
  email: string;
  role: string;
}

export function getSession(): Session | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

export function signIn(email: string, password: string): { ok: true } | { ok: false; error: string } {
  if (email.trim().toLowerCase() !== DEMO_ADMIN.email || password !== DEMO_ADMIN.password) {
    return { ok: false, error: "Those details don't match the demo account shown below." };
  }
  try {
    localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ name: DEMO_ADMIN.name, email: DEMO_ADMIN.email, role: DEMO_ADMIN.role }),
    );
  } catch {
    return { ok: false, error: "This browser is blocking storage, so the demo can't sign you in." };
  }
  return { ok: true };
}

export function signOut() {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // Nothing to clear.
  }
}

import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";

/**
 * Firebase web-app settings for the CRM. Every value comes from Vite env vars so
 * the same bundle can target the local emulator, staging, or production projects.
 */
export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
}

const env = import.meta.env as Record<string, string | undefined>;

function readEnv(key: string): string {
  return (env[key] ?? "").trim();
}

/**
 * Reads the Firebase web config from `VITE_FIREBASE_*` env vars.
 * Returns `null` when any required value is missing, which puts the CRM into
 * its original local demo mode (localStorage session + seed data).
 */
export function readFirebaseWebConfig(): FirebaseWebConfig | null {
  const apiKey = readEnv("VITE_FIREBASE_API_KEY");
  const authDomain = readEnv("VITE_FIREBASE_AUTH_DOMAIN");
  const projectId = readEnv("VITE_FIREBASE_PROJECT_ID");
  const appId = readEnv("VITE_FIREBASE_APP_ID");
  if (!apiKey || !authDomain || !projectId || !appId) return null;
  return { apiKey, authDomain, projectId, appId };
}

export function isFirebaseConfigured(): boolean {
  return readFirebaseWebConfig() !== null;
}

let cachedAuth: Auth | null = null;

/**
 * Lazily initialises the Firebase app and returns its client Auth instance.
 * Returns `null` when Firebase is not configured. Must only be called in the
 * browser (all CRM routes render with `ssr: false`).
 */
export function getFirebaseAuth(): Auth | null {
  if (cachedAuth) return cachedAuth;
  const config = readFirebaseWebConfig();
  if (!config) return null;
  const app: FirebaseApp = getApps().length > 0 ? getApp() : initializeApp(config);
  cachedAuth = getAuth(app);
  return cachedAuth;
}

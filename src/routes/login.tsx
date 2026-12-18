import { useState, type FormEvent } from "react";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { Building2, Eye, EyeOff, Info, LogIn } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, RemoteImage } from "@/components/crm/ui";
import { DEMO_ADMIN, isFirebaseAuthEnabled, signIn, takeAuthNotice, waitForSession } from "@/lib/crm/auth";
import { crmHead } from "@/lib/crm/head";
import { usePublicMediaUrl } from "@/lib/crm/media";

export const Route = createFileRoute("/login")({
  // Sign-in state lives in browser storage/Firebase, so this screen only runs in the browser.
  ssr: false,
  beforeLoad: async () => {
    // Waits for Firebase to restore the session (resolves immediately in demo mode).
    const session = await waitForSession();
    if (session) throw redirect({ to: "/dashboard" });
  },
  head: () => crmHead("Sign in", "Sign in to the Dream Planet website CRM."),
  component: LoginPage,
});

function LoginPage() {
  const navigate = useNavigate();
  const firebase = isFirebaseAuthEnabled();
  const [notice] = useState(() => takeAuthNotice());
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({});
  // Login artwork and logo come from Cloudflare R2 through the public media API.
  const backgroundUrl = usePublicMediaUrl("kashmir");
  const logoUrl = usePublicMediaUrl("logo");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) next.email = "Enter a valid email address.";
    if (!password) next.password = "Enter your password.";
    if (next.email || next.password) return setErrors(next);
    setPending(true);
    const result = await signIn(email, password);
    setPending(false);
    if (!result.ok) return setErrors({ form: result.error });
    setErrors({});
    void navigate({ to: "/dashboard" });
  };

  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-[1.1fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-ink lg:block">
        <RemoteImage
          src={backgroundUrl ?? ""}
          alt="Shikaras on Dal Lake, Kashmir"
          loading="eager"
          className="absolute inset-0 size-full object-cover opacity-55"
          fallback={null}
        />
        <div className="absolute inset-0 bg-linear-to-t from-ink via-ink/40 to-ink/10" />
        <div className="relative flex h-full flex-col justify-between p-12 text-ink-foreground">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-lg bg-ink-foreground">
              <RemoteImage
                src={logoUrl ?? ""}
                alt=""
                className="size-7 object-contain"
                fallback={<Building2 className="size-5 text-ink" aria-hidden />}
              />
            </span>
            <span className="text-lg font-bold">Dream Planet</span>
          </div>
          <div className="max-w-md">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-ink-foreground/70">
              Website CRM
            </p>
            <p className="mt-4 font-display text-4xl font-medium leading-tight">
              Every journey on the website, managed from one desk.
            </p>
            <p className="mt-4 text-sm text-ink-foreground/75">
              Destinations, packages, departure cities, enquiries and traveller stories — Travel
              for your soul.
            </p>
          </div>
        </div>
      </aside>

      <main className="flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <RemoteImage
              src={logoUrl ?? ""}
              alt=""
              className="size-9 object-contain"
              fallback={<Building2 className="size-8 text-primary" aria-hidden />}
            />
            <span className="text-lg font-bold">Dream Planet</span>
          </div>
          <h1 className="font-display text-3xl font-medium tracking-tight">Sign in</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Use your administrator account to manage the Dream Planet website.
          </p>

          {notice ? (
            <p
              role="status"
              className="mt-6 rounded-lg border border-primary/30 bg-accent px-3 py-2 text-sm font-medium text-accent-foreground"
            >
              {notice}
            </p>
          ) : null}

          <form onSubmit={submit} noValidate className="mt-8 space-y-4">
            <Field label="Email" htmlFor="email" error={errors.email}>
              <Input
                id="email"
                type="email"
                autoComplete="username"
                placeholder="you@dreamplanettravel.in"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
            <Field label="Password" htmlFor="password" error={errors.password}>
              <div className="relative">
                <Input
                  id="password"
                  type={show ? "text" : "password"}
                  autoComplete="current-password"
                  className="pr-10"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShow((s) => !s)}
                  aria-label={show ? "Hide password" : "Show password"}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-muted-foreground hover:text-foreground"
                >
                  {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </Field>
            {errors.form ? (
              <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">
                {errors.form}
              </p>
            ) : null}
            <Button type="submit" className="h-10 w-full" disabled={pending}>
              <LogIn className="size-4" />
              {pending ? "Signing in…" : "Sign in"}
            </Button>
          </form>

          {firebase ? (
            <div className="mt-6 rounded-xl border border-border bg-card p-4 shadow-card">
              <div className="flex items-start gap-2.5">
                <Info className="mt-0.5 size-4 shrink-0 text-primary" />
                <div className="min-w-0 text-sm">
                  <p className="font-semibold text-foreground">Administrator access only</p>
                  <p className="mt-1 text-muted-foreground">
                    Sign in with the email and password of a Dream Planet administrator account.
                    Other accounts can't open the CRM.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-6 rounded-xl border border-border bg-card p-4 shadow-card">
              <div className="flex items-start gap-2.5">
                <Info className="mt-0.5 size-4 shrink-0 text-primary" />
                <div className="min-w-0 text-sm">
                  <p className="font-semibold text-foreground">Demo sign-in only</p>
                  <p className="mt-1 text-muted-foreground">
                    Firebase isn't configured, so this prototype has no real authentication yet.
                    Use the demo administrator account:
                  </p>
                  <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
                    <dt className="text-muted-foreground">Email</dt>
                    <dd className="truncate font-mono text-foreground">{DEMO_ADMIN.email}</dd>
                    <dt className="text-muted-foreground">Password</dt>
                    <dd className="font-mono text-foreground">{DEMO_ADMIN.password}</dd>
                  </dl>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-3"
                    onClick={() => {
                      setEmail(DEMO_ADMIN.email);
                      setPassword(DEMO_ADMIN.password);
                      setErrors({});
                    }}
                  >
                    Fill in demo details
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

import { useState, type FormEvent } from "react";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { Eye, EyeOff, Info, LogIn } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/crm/ui";
import { DEMO_ADMIN, getSession, signIn } from "@/lib/crm/auth";
import { crmHead } from "@/lib/crm/head";
import { siteMedia } from "@/lib/crm/seed-catalog";

export const Route = createFileRoute("/login")({
  // The demo session lives in browser storage, so this screen can only run in the browser.
  ssr: false,
  beforeLoad: () => {
    if (getSession()) throw redirect({ to: "/dashboard" });
  },
  head: () => crmHead("Sign in", "Sign in to the Dream Planet website CRM (demo)."),
  component: LoginPage,
});

function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({});

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) next.email = "Enter a valid email address.";
    if (!password) next.password = "Enter your password.";
    if (next.email || next.password) return setErrors(next);
    const result = signIn(email, password);
    if (!result.ok) return setErrors({ form: result.error });
    setErrors({});
    void navigate({ to: "/dashboard" });
  };

  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-[1.1fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-ink lg:block">
        <img
          src={siteMedia["kashmir"]}
          alt="Shikaras on Dal Lake, Kashmir"
          fetchPriority="high"
          className="absolute inset-0 size-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-linear-to-t from-ink via-ink/40 to-ink/10" />
        <div className="relative flex h-full flex-col justify-between p-12 text-ink-foreground">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-lg bg-ink-foreground">
              <img src="/favicon.png" alt="" className="size-7 object-contain" />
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
              Destinations, packages, departure cities, page content, enquiries and traveller
              stories — Travel for your soul.
            </p>
          </div>
        </div>
      </aside>

      <main className="flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <img src="/favicon.png" alt="" className="size-9 object-contain" />
            <span className="text-lg font-bold">Dream Planet</span>
          </div>
          <h1 className="font-display text-3xl font-medium tracking-tight">Sign in</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Use your administrator account to manage the Dream Planet website.
          </p>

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
            <Button type="submit" className="h-10 w-full">
              <LogIn className="size-4" />
              Sign in
            </Button>
          </form>

          <div className="mt-6 rounded-xl border border-border bg-card p-4 shadow-card">
            <div className="flex items-start gap-2.5">
              <Info className="mt-0.5 size-4 shrink-0 text-primary" />
              <div className="min-w-0 text-sm">
                <p className="font-semibold text-foreground">Demo sign-in only</p>
                <p className="mt-1 text-muted-foreground">
                  This prototype has no real authentication or security yet. Use the demo
                  administrator account:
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
        </div>
      </main>
    </div>
  );
}

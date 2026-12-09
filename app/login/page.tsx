"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRightIcon,
  ChartBarIcon,
  EnvelopeSimpleIcon,
  EyeIcon,
  EyeSlashIcon,
  LockKeyIcon,
  ScalesIcon,
  ShieldCheckIcon,
  SignInIcon,
  SparkleIcon,
  UserIcon,
  UsersThreeIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { getBrowserClient } from "../../src/lib/db/client";

const DEMO_PASSWORD = "exportready-demo-only";

const DEMO_LOGINS = [
  {
    label: "Documentation Officer",
    hint: "Explore, confirm, resolve",
    email: "demo-officer@exportready.local",
    Icon: UserIcon,
  },
  {
    label: "Exporter Manager (owner)",
    hint: "Approve, oversee, delegate",
    email: "demo-manager@exportready.local",
    Icon: ShieldCheckIcon,
  },
  {
    label: "Researcher",
    hint: "Read-only, evaluation",
    email: "demo-researcher@exportready.local",
    Icon: ChartBarIcon,
  },
];

const FEATURES = [
  { text: "AI reads and explains", Icon: ShieldCheckIcon },
  { text: "Code compares the values", Icon: ScalesIcon },
  { text: "People decide", Icon: UsersThreeIcon },
];

function friendlyAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("invalid login credentials")) return "The email or password is wrong.";
  if (lower.includes("email not confirmed")) return "Confirm your email address before you sign in.";
  if (lower.includes("rate limit") || lower.includes("too many")) return "Too many tries. Wait a minute, then try again.";
  return message;
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [next, setNext] = useState("/dashboard");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const target = params.get("next");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (target && target.startsWith("/")) setNext(target);

    // A signed-in person goes straight to the dashboard.
    void getBrowserClient()
      .auth.getSession()
      .then(({ data }) => {
        if (data.session) router.replace(target && target.startsWith("/") ? target : "/dashboard");
      });
  }, [router]);

  const emailProblem =
    touched && !email.trim()
      ? "Enter your company email."
      : touched && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
        ? "Enter a valid email address."
        : null;
  const passwordProblem = touched && !password ? "Enter your password." : null;

  async function signInWith(address: string, secret: string, key: string) {
    setBusy(key);
    setError(null);
    try {
      const { error: signInError } = await getBrowserClient().auth.signInWithPassword({
        email: address,
        password: secret,
      });
      if (signInError) {
        setError(friendlyAuthError(signInError.message));
        return;
      }
      router.replace(next);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not sign in.");
    } finally {
      setBusy(null);
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTouched(true);
    if (!email.trim() || !password || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return;
    await signInWith(email.trim(), password, "form");
  }

  return (
    <div className="min-h-screen bg-surface lg:grid lg:h-screen lg:grid-cols-[1.05fr_1fr] lg:overflow-hidden">
      {/* Brand panel */}
      <aside className="relative hidden overflow-hidden bg-brand-deep px-10 py-8 text-surface lg:flex lg:h-full lg:flex-col lg:justify-between">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/login-hero.jpg"
          alt=""
          aria-hidden="true"
          className="absolute inset-0 h-full w-full object-cover opacity-70"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-brand-deep/95 via-brand-deep/75 to-brand-mid/85" />
        <div className="absolute -left-24 top-24 h-72 w-72 rounded-full bg-brand-glow/20 blur-3xl" />

        <div className="relative">
          <span className="inline-flex items-center rounded-xl bg-surface px-3 py-2 shadow-lg">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.webp" alt="ExportReady AI" className="h-8 w-auto" />
          </span>
          <p className="mt-2 text-sm text-surface/75">Internal document-readiness check.</p>
        </div>

        <div className="relative max-w-lg">
          <h2 className="text-3xl font-bold leading-[1.2] tracking-tight">
            Find the mismatch before the pack goes to your{" "}
            <span className="text-brand-glow">Customs House Agent.</span>
          </h2>
          <ul className="mt-6 space-y-3">
            {FEATURES.map(({ text, Icon }) => (
              <li key={text} className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-glow/15 text-brand-glow ring-1 ring-brand-glow/30">
                  <Icon size={20} />
                </span>
                <span className="text-sm text-surface/90">{text}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative flex items-center gap-2 text-xs text-surface/75">
          <ShieldCheckIcon size={16} className="text-brand-glow" />
          Secure <span aria-hidden="true">•</span> Reliable <span aria-hidden="true">•</span> Built for Sri Lankan
          Exporters
        </p>
      </aside>

      {/* Form panel */}
      <main className="relative flex items-center justify-center overflow-hidden bg-surface px-5 py-8 lg:h-full lg:rounded-l-[3rem] lg:px-10 lg:py-6">
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          <div className="absolute -right-20 -top-24 h-72 w-72 rounded-full bg-brand-soft blur-2xl" />
          <div className="absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-brand-soft blur-2xl" />
        </div>

        <div className="relative w-full max-w-md lg:max-h-full lg:overflow-y-auto">
          <div className="mb-5 flex items-center lg:hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.webp" alt="ExportReady AI" className="h-8 w-auto" />
          </div>

          <span className="inline-flex items-center gap-2 rounded-full bg-brand-soft px-3 py-1.5 text-xs font-semibold text-primary">
            <LockKeyIcon size={14} weight="fill" /> Welcome back
          </span>

          <h1 className="mt-3 text-3xl font-bold tracking-tight text-ink">Sign in</h1>
          <p className="mt-1 text-sm text-ink-body">Use your company email and password.</p>

          <form onSubmit={submit} noValidate className="mt-5 space-y-4">
            <div>
              <label htmlFor="email" className="flex items-center gap-2 text-sm font-semibold text-ink">
                <EnvelopeSimpleIcon size={16} weight="fill" className="text-primary" />
                Company email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="you@company.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                onBlur={() => setTouched(true)}
                aria-invalid={Boolean(emailProblem)}
                aria-describedby={emailProblem ? "email-error" : undefined}
                className="mt-1.5 h-11 w-full rounded-xl border border-line bg-surface px-4 text-ink shadow-sm placeholder:text-ink-subtle/70"
              />
              {emailProblem && (
                <p id="email-error" className="mt-1 text-xs font-semibold text-critical">
                  {emailProblem}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="password" className="flex items-center gap-2 text-sm font-semibold text-ink">
                <LockKeyIcon size={16} weight="fill" className="text-primary" />
                Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  onBlur={() => setTouched(true)}
                  aria-invalid={Boolean(passwordProblem)}
                  aria-describedby={passwordProblem ? "password-error" : undefined}
                  className="h-11 w-full rounded-xl border border-line bg-surface px-4 pr-12 text-ink shadow-sm placeholder:text-ink-subtle/70"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-ink-subtle hover:bg-surface-muted"
                >
                  {showPassword ? <EyeSlashIcon size={18} /> : <EyeIcon size={18} />}
                </button>
              </div>
              {passwordProblem && (
                <p id="password-error" className="mt-1 text-xs font-semibold text-critical">
                  {passwordProblem}
                </p>
              )}
            </div>

            {error && (
              <p
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-critical bg-critical-bg px-3 py-2 text-sm text-critical"
              >
                <WarningCircleIcon size={18} className="mt-0.5 shrink-0" />
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy !== null}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-surface shadow-lg shadow-primary/25 hover:bg-primary-hover disabled:opacity-60"
            >
              <SignInIcon size={18} weight="bold" />
              {busy === "form" ? "Signing in…" : "Sign in"}
              {busy === "form" ? null : <ArrowRightIcon size={16} weight="bold" />}
            </button>
          </form>

          <div className="my-4 flex items-center gap-3 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
            <span className="h-px flex-1 bg-line" />
            or
            <span className="h-px flex-1 bg-line" />
          </div>

          <div className="flex items-center justify-between text-sm">
            <Link href="/forgot-password" className="inline-flex items-center gap-2 font-semibold text-ink-body">
              <LockKeyIcon size={16} className="text-primary" />
              Forgot password?
            </Link>
            <Link href="/signup" className="inline-flex items-center gap-1 font-semibold text-primary">
              Create an account <ArrowRightIcon size={14} weight="bold" />
            </Link>
          </div>

          <section aria-labelledby="demo-title" className="mt-5 rounded-2xl border border-line bg-surface p-4 shadow-sm">
            <h2 id="demo-title" className="flex items-center gap-2 text-sm font-bold text-ink">
              <SparkleIcon size={16} weight="fill" className="text-primary" />
              Demo logins
            </h2>
            <p className="mt-0.5 text-xs text-ink-subtle">
              One click for a quick demo. Password for all: <span className="font-mono text-ink-body">{DEMO_PASSWORD}</span>
            </p>

            <ul className="mt-3 space-y-1.5">
              {DEMO_LOGINS.map((demo) => (
                <li key={demo.email}>
                  <button
                    type="button"
                    onClick={() => void signInWith(demo.email, DEMO_PASSWORD, demo.email)}
                    disabled={busy !== null}
                    className="flex w-full items-center gap-3 rounded-lg border border-line bg-surface px-3 py-1.5 text-left hover:border-brand-line hover:bg-brand-soft/60 disabled:opacity-60"
                  >
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-soft text-primary">
                      <demo.Icon size={16} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-ink">{demo.label}</span>
                      <span className="block truncate font-mono text-[11px] text-ink-subtle">{demo.email}</span>
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-primary">
                      {busy === demo.email ? "Signing in…" : "Sign in"}
                      {busy === demo.email ? null : <ArrowRightIcon size={12} weight="bold" />}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <p className="mt-4 flex items-center justify-center gap-3 text-center text-[11px] text-ink-subtle">
            <span className="h-px w-8 bg-line" aria-hidden="true" />
            Internal document-readiness check. Not customs approval.
            <span className="h-px w-8 bg-line" aria-hidden="true" />
          </p>
        </div>
      </main>
    </div>
  );
}

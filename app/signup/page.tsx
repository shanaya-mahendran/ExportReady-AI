"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArchiveBoxIcon, CheckCircleIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { getBrowserClient, getAccessToken } from "../../src/lib/db/client";

type Mode = "create" | "join";

export default function SignupPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [mode, setMode] = useState<Mode>("create");
  const [organisation, setOrganisation] = useState("");
  const [role, setRole] = useState<"documentation" | "owner">("documentation");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<null | "signed-in" | "confirm-email">(null);

  const passwordProblem =
    password && password.length < 8 ? "Use at least 8 characters." : confirm && confirm !== password ? "The two passwords do not match." : null;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError("Use a password with at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    if (!organisation.trim()) {
      setError(mode === "create" ? "Enter a name for your organisation." : "Enter the organisation name to join.");
      return;
    }

    setBusy(true);
    try {
      const { data, error: signUpError } = await getBrowserClient().auth.signUp({
        email: email.trim(),
        password,
        options: { data: { display_name: fullName.trim() } },
      });
      if (signUpError) {
        setError(signUpError.message);
        return;
      }

      if (!data.session) {
        // Email confirmation is on. The profile is created after the first sign-in.
        setDone("confirm-email");
        return;
      }

      const token = await getAccessToken();
      const response = await fetch("/api/onboarding", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token ?? ""}` },
        body: JSON.stringify({
          full_name: fullName.trim(),
          role,
          ...(mode === "create" ? { organisation_name: organisation.trim() } : { join_organisation: organisation.trim() }),
        }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setError(payload?.error ?? "The account was created, but the organisation step failed.");
        return;
      }
      setDone("signed-in");
      router.replace("/dashboard");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create the account.");
    } finally {
      setBusy(false);
    }
  }

  if (done === "confirm-email") {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-5 py-12">
        <div role="status" className="rounded-lg border border-success bg-success-bg p-6">
          <p className="flex items-center gap-2 text-sm font-semibold text-success">
            <CheckCircleIcon size={18} /> Check your email
          </p>
          <p className="mt-2 text-sm text-ink-body">
            We sent a confirmation link to {email}. Open it, then sign in. Your organisation is created on the first
            sign-in.
          </p>
          <Link href="/login" className="mt-4 inline-block text-sm font-semibold text-primary underline decoration-line">
            Go to sign in
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center px-5 py-12">
      <div className="mb-6 flex items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-md bg-primary text-surface">
          <ArchiveBoxIcon size={22} weight="duotone" />
        </span>
        <span>
          <span className="block text-base font-bold text-ink">ExportReady AI</span>
          <span className="block text-xs text-ink-subtle">Internal document-readiness check</span>
        </span>
      </div>

      <h1 className="text-2xl font-bold tracking-tight text-ink">Create an account</h1>
      <p className="mt-1 text-sm text-ink-body">Start a new organisation, or join the one your manager uses.</p>

      <form onSubmit={submit} className="mt-6 space-y-4 rounded-lg border border-line bg-surface p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="full-name" className="block text-sm font-semibold text-ink-body">
              Full name
            </label>
            <input
              id="full-name"
              required
              autoComplete="name"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              className="mt-1 h-11 w-full rounded-md border border-line bg-surface px-3 text-ink"
            />
          </div>
          <div>
            <label htmlFor="email" className="block text-sm font-semibold text-ink-body">
              Company email
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="mt-1 h-11 w-full rounded-md border border-line bg-surface px-3 text-ink"
            />
          </div>
          <div>
            <label htmlFor="password" className="block text-sm font-semibold text-ink-body">
              Password
            </label>
            <input
              id="password"
              type="password"
              required
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-describedby="password-help"
              className="mt-1 h-11 w-full rounded-md border border-line bg-surface px-3 text-ink"
            />
            <p id="password-help" className="mt-1 text-xs text-ink-subtle">
              At least 8 characters.
            </p>
          </div>
          <div>
            <label htmlFor="confirm" className="block text-sm font-semibold text-ink-body">
              Confirm password
            </label>
            <input
              id="confirm"
              type="password"
              required
              autoComplete="new-password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              aria-invalid={Boolean(passwordProblem)}
              aria-describedby={passwordProblem ? "confirm-error" : undefined}
              className="mt-1 h-11 w-full rounded-md border border-line bg-surface px-3 text-ink"
            />
            {passwordProblem && (
              <p id="confirm-error" className="mt-1 text-xs font-semibold text-critical">
                {passwordProblem}
              </p>
            )}
          </div>
        </div>

        <fieldset className="rounded-md border border-line p-3">
          <legend className="px-1 text-sm font-semibold text-ink-body">Organisation</legend>
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="inline-flex items-center gap-2">
              <input type="radio" name="mode" checked={mode === "create"} onChange={() => setMode("create")} />
              Create a new organisation
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="radio" name="mode" checked={mode === "join"} onChange={() => setMode("join")} />
              Join an existing organisation
            </label>
          </div>
          <label htmlFor="organisation" className="mt-3 block text-sm font-semibold text-ink-body">
            {mode === "create" ? "New organisation name" : "Exact organisation name"}
          </label>
          <input
            id="organisation"
            required
            value={organisation}
            onChange={(event) => setOrganisation(event.target.value)}
            placeholder={mode === "create" ? "Ceylon Tea Exporters (Pvt) Ltd" : "ExportReady Demo Organisation"}
            className="mt-1 h-11 w-full rounded-md border border-line bg-surface px-3 text-ink"
          />
        </fieldset>

        <div>
          <label htmlFor="role" className="block text-sm font-semibold text-ink-body">
            Your role
          </label>
          <select
            id="role"
            value={role}
            onChange={(event) => setRole(event.target.value as "documentation" | "owner")}
            className="mt-1 h-11 w-full rounded-md border border-line bg-surface px-3 text-ink"
          >
            <option value="documentation">Documentation Officer</option>
            <option value="owner">Exporter Manager</option>
          </select>
          <p className="mt-1 text-xs text-ink-subtle">
            Researcher is not open for sign-up. It exists only for the evaluation demo.
          </p>
        </div>

        {error && (
          <p role="alert" className="flex items-start gap-2 rounded-md border border-critical bg-critical-bg px-3 py-2 text-sm text-critical">
            <WarningCircleIcon size={18} className="mt-0.5 shrink-0" />
            {error}
          </p>
        )}

        <button
          disabled={busy}
          className="h-11 w-full rounded-md bg-primary text-sm font-semibold text-surface disabled:opacity-60"
        >
          {busy ? "Creating the account…" : "Create account"}
        </button>

        <p className="text-center text-sm text-ink-body">
          Already have an account?{" "}
          <Link href="/login" className="font-semibold text-primary underline decoration-line">
            Sign in
          </Link>
        </p>
      </form>
    </main>
  );
}

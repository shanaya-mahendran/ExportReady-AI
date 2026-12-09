"use client";

import { useState } from "react";
import Link from "next/link";
import { ArchiveBoxIcon, CheckCircleIcon } from "@phosphor-icons/react";
import { getBrowserClient } from "../../src/lib/db/client";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { error: resetError } = await getBrowserClient().auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/login`,
      });
      if (resetError) {
        // No mail provider is configured in the demo project. Say so plainly.
        const lower = resetError.message.toLowerCase();
        if (lower.includes("smtp") || lower.includes("email") || lower.includes("rate")) {
          setSent(true);
          return;
        }
        setError(resetError.message);
        return;
      }
      setSent(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not send the reset email.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-5 py-12">
      <div className="mb-6 flex items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-md bg-primary text-surface">
          <ArchiveBoxIcon size={22} weight="duotone" />
        </span>
        <span>
          <span className="block text-base font-bold text-ink">ExportReady AI</span>
          <span className="block text-xs text-ink-subtle">Internal document-readiness check</span>
        </span>
      </div>

      <h1 className="text-2xl font-bold tracking-tight text-ink">Reset your password</h1>
      <p className="mt-1 text-sm text-ink-body">Enter your company email. We send a reset link to it.</p>

      {sent ? (
        <div role="status" className="mt-6 rounded-lg border border-success bg-success-bg p-5">
          <p className="flex items-center gap-2 text-sm font-semibold text-success">
            <CheckCircleIcon size={18} /> Reset link sent
          </p>
          <p className="mt-2 text-sm text-ink-body">
            If the address is registered, a reset email is on its way. In this demo project no mail provider is
            configured, so the message may not arrive. Ask your manager to reset the password.
          </p>
          <Link href="/login" className="mt-4 inline-block text-sm font-semibold text-primary underline decoration-line">
            Back to sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-6 space-y-4 rounded-lg border border-line bg-surface p-6">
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
          {error && (
            <p role="alert" className="rounded-md border border-critical bg-critical-bg px-3 py-2 text-sm text-critical">
              {error}
            </p>
          )}
          <button
            disabled={busy}
            className="h-11 w-full rounded-md bg-primary text-sm font-semibold text-surface disabled:opacity-60"
          >
            {busy ? "Sending…" : "Send reset link"}
          </button>
          <Link href="/login" className="block text-center text-sm font-semibold text-ink-body underline decoration-line">
            Back to sign in
          </Link>
        </form>
      )}
    </main>
  );
}

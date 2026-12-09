"use client";

import Link from "next/link";
import { ShieldWarningIcon } from "@phosphor-icons/react";

export default function AccessDeniedPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-5 py-12">
      <div className="rounded-lg border border-line bg-surface p-8">
        <span className="grid h-12 w-12 place-items-center rounded-md bg-critical-bg text-critical">
          <ShieldWarningIcon size={24} />
        </span>
        <h1 className="mt-4 text-2xl font-bold tracking-tight text-ink">Access denied</h1>
        <p className="mt-2 text-sm text-ink-body">
          Your role or your organisation does not allow this page. Nothing was changed.
        </p>
        <ul className="mt-4 space-y-1 text-sm text-ink-body">
          <li>Documentation Officer: upload, confirm, resolve, request approval.</li>
          <li>Exporter Manager: approve, override, delete data.</li>
          <li>Researcher: read only, plus the evaluation dashboard.</li>
        </ul>
        <p className="mt-4 text-xs text-ink-subtle">
          If you need more access, ask an Exporter Manager in your organisation to change your role.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href="/dashboard"
            className="inline-flex h-10 items-center rounded-md bg-primary px-4 text-sm font-semibold text-surface"
          >
            Go to dashboard
          </Link>
          <Link
            href="/login"
            className="inline-flex h-10 items-center rounded-md border border-line px-4 text-sm font-semibold text-ink-body"
          >
            Sign in as another user
          </Link>
        </div>
      </div>
      <p className="mt-6 text-center text-xs text-ink-subtle">
        Internal document-readiness check. Not customs approval.
      </p>
    </main>
  );
}

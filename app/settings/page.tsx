"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Shell, { roleLabel } from "../components/shell";
import { apiFetch, ApiError } from "../../src/lib/api/client";
import { formatDate } from "../../src/lib/ui/overview";

interface TeamPayload {
  role: string;
  members: Array<{ id: string; role: string; display_name: string | null }>;
  organisation: { id: string; name: string; created_at: string } | null;
}

export default function SettingsPage() {
  const router = useRouter();
  const [data, setData] = useState<TeamPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await apiFetch<TeamPayload>("/api/team"));
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        router.push("/sign-in");
        return;
      }
      setError(caught instanceof Error ? caught.message : "Could not load the settings.");
    }
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  return (
    <Shell role={data?.role} active="settings">
      <main className="mx-auto max-w-4xl px-5 py-8">
        <div className="mb-6">
          <p className="text-xs font-semibold text-primary">Administration</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink sm:text-3xl">Settings</h1>
          <p className="mt-1 text-sm text-ink-body">Your organisation, access and data rules.</p>
        </div>

        {error && (
          <div role="alert" className="mb-4 rounded-md border border-critical bg-critical-bg px-4 py-3 text-sm text-critical">
            {error}
          </div>
        )}

        {data === null && !error && (
          <p role="status" className="rounded-lg border border-line bg-surface px-5 py-8 text-sm text-ink-subtle">
            Loading settings…
          </p>
        )}

        {data !== null && (
          <div className="space-y-5">
            <section className="rounded-lg border border-line bg-surface p-5">
              <h2 className="text-sm font-bold text-ink">Organisation</h2>
              <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                <div>
                  <dt className="text-xs font-semibold text-ink-subtle">Name</dt>
                  <dd className="text-sm text-ink">{data.organisation?.name ?? "Not set"}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-ink-subtle">Created</dt>
                  <dd className="text-sm text-ink">{formatDate(data.organisation?.created_at ?? null)}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-ink-subtle">Members</dt>
                  <dd className="text-sm text-ink">{data.members.length}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-ink-subtle">Your role</dt>
                  <dd className="text-sm text-ink">{roleLabel(data.role)}</dd>
                </div>
              </dl>
              <Link href="/team" className="mt-4 inline-block text-sm font-semibold text-primary underline decoration-line">
                Manage team and permissions
              </Link>
            </section>

            <section className="rounded-lg border border-line bg-surface p-5">
              <h2 className="text-sm font-bold text-ink">Access and privacy</h2>
              <ul className="mt-3 space-y-2 text-sm text-ink-body">
                <li>Each organisation sees only its own rows. Row-level security enforces this in the database.</li>
                <li>Files sit in a private bucket. A link is signed and expires after 10 minutes.</li>
                <li>A hand-off link expires on its own date. You can see the date in the shipment report tab.</li>
                <li>Document text is data. The model has no tools and cannot change a result.</li>
                <li>Every state change writes an audit event with the person who made it.</li>
              </ul>
            </section>

            <section className="rounded-lg border border-line bg-surface p-5">
              <h2 className="text-sm font-bold text-ink">Data retention</h2>
              <p className="mt-2 text-sm text-ink-body">
                A shipment and its files stay until an exporter manager deletes them. Delete data removes the files,
                the values and the derived outputs. The deletion event stays in the audit trail.
              </p>
              <p className="mt-2 text-xs text-ink-subtle">
                A retention period is not enforced by the app. Agree one with your organisation before real use.
              </p>
            </section>

            <section className="rounded-lg border border-critical bg-critical-bg p-5">
              <h2 className="text-sm font-bold text-critical">Delete shipment data</h2>
              <p className="mt-1 text-sm text-critical">
                Open the shipment, then use the Report tab. Only an exporter manager can delete.
              </p>
              <Link
                href="/shipments"
                className="mt-3 inline-block rounded-md border border-critical px-4 py-2 text-sm font-semibold text-critical"
              >
                Choose a shipment
              </Link>
            </section>

            <p className="text-xs text-ink-subtle">
              Personal data handling must be reviewed under the Personal Data Protection Act, No. 9 of 2022, before
              any real use.
            </p>
          </div>
        )}
      </main>
    </Shell>
  );
}

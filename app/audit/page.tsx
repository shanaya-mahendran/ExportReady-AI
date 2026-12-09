"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Shell from "../components/shell";
import { apiFetch, ApiError } from "../../src/lib/api/client";
import { auditLabel, formatDateTime, type OverviewPayload } from "../../src/lib/ui/overview";

export default function AuditPage() {
  const router = useRouter();
  const [data, setData] = useState<OverviewPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const payload = await apiFetch<OverviewPayload>("/api/overview");
      setData(payload);
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        router.push("/sign-in");
        return;
      }
      setError(caught instanceof Error ? caught.message : "Could not load the audit trail.");
    }
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  return (
    <Shell role={data?.role} active="audit">
      <main className="mx-auto max-w-6xl px-5 py-8">
        <div className="mb-6">
          <p className="text-xs font-semibold text-primary">Administration</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink sm:text-3xl">Audit trail</h1>
          <p className="mt-1 text-sm text-ink-body">
            Every state change is recorded with the person who made it. Entries are never edited.
          </p>
        </div>

        {error && (
          <div role="alert" className="rounded-md border border-critical bg-critical-bg px-4 py-3 text-sm text-critical">
            {error}
          </div>
        )}

        {data === null && !error && (
          <p role="status" className="rounded-lg border border-line bg-surface px-5 py-8 text-sm text-ink-subtle">
            Loading audit events…
          </p>
        )}

        {data !== null && data.audit.length === 0 && (
          <div className="rounded-lg border border-line bg-surface px-5 py-10 text-center">
            <h2 className="text-base font-semibold text-ink">No audit events yet</h2>
            <p className="mt-1 text-sm text-ink-body">Create a shipment to start the trail.</p>
          </div>
        )}

        {data !== null && data.audit.length > 0 && (
          <div className="overflow-x-auto rounded-lg border border-line bg-surface">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="bg-surface-muted text-xs font-bold text-ink-subtle">
                <tr>
                  <th className="px-4 py-3">When</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Record</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.audit.map((event) => (
                  <tr key={event.id}>
                    <td className="tabular whitespace-nowrap px-4 py-3 text-xs text-ink-subtle">
                      {formatDateTime(event.created_at)}
                    </td>
                    <td className="px-4 py-3 font-semibold text-ink">{auditLabel(event.action)}</td>
                    <td className="px-4 py-3 text-ink-body">{event.entity}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </Shell>
  );
}

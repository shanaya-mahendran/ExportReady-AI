"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Shell from "../components/shell";
import { apiFetch, ApiError } from "../../src/lib/api/client";
import {
  docLabel,
  statusLabel,
  type OverviewChecklistItem,
  type OverviewPayload,
} from "../../src/lib/ui/overview";

export default function ChecklistsPage() {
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
      setError(caught instanceof Error ? caught.message : "Could not load the checklists.");
    }
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const shipments = data?.shipments ?? [];
  const byShipment = new Map<string, OverviewChecklistItem[]>();
  for (const item of data?.checklist ?? []) {
    const list = byShipment.get(item.shipment_id) ?? [];
    list.push(item);
    byShipment.set(item.shipment_id, list);
  }

  return (
    <Shell role={data?.role} active="checklists">
      <main className="mx-auto max-w-6xl px-5 py-8">
        <div className="mb-6">
          <p className="text-xs font-semibold text-primary">Workspace</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink sm:text-3xl">Checklists</h1>
          <p className="mt-1 text-sm text-ink-body">
            Required documents for each shipment. A missing document blocks approval.
          </p>
        </div>

        {error && (
          <div role="alert" className="rounded-md border border-critical bg-critical-bg px-4 py-3 text-sm text-critical">
            {error}
          </div>
        )}

        {data === null && !error && (
          <p role="status" className="rounded-lg border border-line bg-surface px-5 py-8 text-sm text-ink-subtle">
            Loading checklists…
          </p>
        )}

        {data !== null && shipments.length === 0 && (
          <div className="rounded-lg border border-line bg-surface px-5 py-10 text-center">
            <h2 className="text-base font-semibold text-ink">No shipments yet</h2>
            <p className="mt-1 text-sm text-ink-body">A checklist is created with each new shipment.</p>
          </div>
        )}

        {data !== null && shipments.length > 0 && (
          <ul className="grid gap-4 md:grid-cols-2">
            {shipments.map((shipment) => {
              const items = byShipment.get(shipment.id) ?? [];
              const required = items.filter((item) => item.required);
              const present = required.filter((item) => item.present);
              const missing = required.filter((item) => !item.present);
              const complete = required.length > 0 && missing.length === 0;
              return (
                <li key={shipment.id} className="rounded-lg border border-line bg-surface p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-bold text-ink">
                        {shipment.shipment_reference ?? "Untitled shipment"}
                      </h2>
                      <p className="mt-0.5 text-xs text-ink-subtle">{statusLabel(shipment.status)}</p>
                    </div>
                    <span
                      className={`whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-bold ${
                        complete
                          ? "border-success bg-success-bg text-success"
                          : "border-warning bg-warning-bg text-warning"
                      }`}
                    >
                      {complete ? "Complete" : "Incomplete"}
                    </span>
                  </div>

                  <p className="tabular mt-3 text-sm text-ink-body">
                    {present.length} of {required.length} required documents present
                  </p>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-neutral-bg" aria-hidden="true">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${required.length === 0 ? 0 : Math.round((present.length / required.length) * 100)}%` }}
                    />
                  </div>

                  {missing.length > 0 && (
                    <p className="mt-3 text-xs text-ink-body">
                      Missing: {missing.map((item) => docLabel(item.doc_type)).join(", ")}
                    </p>
                  )}

                  <Link
                    href={`/shipments/${shipment.id}#checklist`}
                    className="mt-4 inline-block text-sm font-semibold text-primary underline decoration-line"
                  >
                    Open checklist
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </Shell>
  );
}

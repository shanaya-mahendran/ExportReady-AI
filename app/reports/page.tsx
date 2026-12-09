"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Shell from "../components/shell";
import { apiFetch, ApiError } from "../../src/lib/api/client";
import {
  docLabel,
  isOpenIssue,
  statusLabel,
  type OverviewPayload,
} from "../../src/lib/ui/overview";

export default function ReportsPage() {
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
      setError(caught instanceof Error ? caught.message : "Could not load the reports.");
    }
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const shipments = data?.shipments ?? [];
  const openIssues = (data?.issues ?? []).filter(isOpenIssue);

  return (
    <Shell role={data?.role} active="reports">
      <main className="mx-auto max-w-6xl px-5 py-8">
        <div className="mb-6">
          <p className="text-xs font-semibold text-primary">Workspace</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink sm:text-3xl">Reports</h1>
          <p className="mt-1 text-sm text-ink-body">
            A report is blocked while a gate fails. The reasons are listed before the export.
          </p>
        </div>

        {error && (
          <div role="alert" className="rounded-md border border-critical bg-critical-bg px-4 py-3 text-sm text-critical">
            {error}
          </div>
        )}

        {data === null && !error && (
          <p role="status" className="rounded-lg border border-line bg-surface px-5 py-8 text-sm text-ink-subtle">
            Loading reports…
          </p>
        )}

        {data !== null && shipments.length === 0 && (
          <div className="rounded-lg border border-line bg-surface px-5 py-10 text-center">
            <h2 className="text-base font-semibold text-ink">No shipments yet</h2>
            <p className="mt-1 text-sm text-ink-body">Create a shipment to build a readiness report.</p>
          </div>
        )}

        {data !== null && shipments.length > 0 && (
          <ul className="space-y-4">
            {shipments.map((shipment) => {
              const critical = openIssues.filter(
                (issue) => issue.shipment_id === shipment.id && issue.severity === "critical",
              );
              const items = (data.checklist ?? []).filter(
                (item) => item.shipment_id === shipment.id && item.required,
              );
              const missing = items.filter((item) => !item.present);
              const approved = shipment.status === "approved" || shipment.status === "handed_off" || shipment.status === "closed";
              // An empty checklist is missing input, not a pass.
              const noChecklist = items.length === 0;
              const blocked = !approved && (critical.length > 0 || missing.length > 0 || noChecklist);
              const ready = !approved && !blocked;

              return (
                <li key={shipment.id} className="rounded-lg border border-line bg-surface p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-bold text-ink">
                        {shipment.shipment_reference ?? "Untitled shipment"}
                      </h2>
                      <p className="mt-0.5 text-xs text-ink-subtle">{statusLabel(shipment.status)}</p>
                    </div>
                    <span
                      className={`whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-bold ${
                        approved
                          ? "border-success bg-success-bg text-success"
                          : blocked
                            ? "border-critical bg-critical-bg text-critical"
                            : "border-info bg-info-bg text-info"
                      }`}
                    >
                      {approved ? "Report available" : blocked ? "Blocked" : "Ready for approval"}
                    </span>
                  </div>

                  {!approved && (
                    <ul className="mt-3 space-y-1 text-xs text-ink-body">
                      {critical.length > 0 && (
                        <li>
                          {critical.length} open Critical {critical.length === 1 ? "issue" : "issues"} must be resolved
                          or overridden.
                        </li>
                      )}
                      {missing.length > 0 && (
                        <li>Missing documents: {missing.map((item) => docLabel(item.doc_type)).join(", ")}.</li>
                      )}
                      {noChecklist && (
                        <li>No checklist yet. Open the shipment to build it. Not enough data to approve.</li>
                      )}
                      {ready && <li>No blocker found. Approval still needs a named approver.</li>}
                    </ul>
                  )}
                  {approved && (
                    <p className="mt-3 text-xs text-ink-body">
                      The report and the hand-off pack are in the shipment. They carry the label internal
                      document-readiness check.
                    </p>
                  )}

                  <Link
                    href={`/shipments/${shipment.id}#report`}
                    className="mt-4 inline-block text-sm font-semibold text-primary underline decoration-line"
                  >
                    {approved ? "Open report" : "Open report and gates"}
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

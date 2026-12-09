"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Shell from "../components/shell";
import { apiFetch, ApiError } from "../../src/lib/api/client";
import {
  formatDate,
  formatDateTime,
  isOpenIssue,
  isOverdue,
  severityRank,
  statusLabel,
  type OverviewPayload,
} from "../../src/lib/ui/overview";

export default function DashboardPage() {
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
      setError(caught instanceof Error ? caught.message : "Could not load the dashboard.");
    }
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const shipments = data?.shipments ?? [];
  const openIssues = (data?.issues ?? []).filter(isOpenIssue);
  const critical = openIssues.filter((issue) => issue.severity === "critical");
  const underReview = shipments.filter((shipment) =>
    ["collecting", "extracting", "under_review", "issues_open"].includes(shipment.status),
  );
  const readyForApproval = shipments.filter((shipment) => shipment.status === "ready_for_approval");
  const attention = [...openIssues]
    .sort((left, right) => severityRank(left) - severityRank(right))
    .slice(0, 5);

  const stats = [
    { label: "Total shipments", value: shipments.length, hint: "In this organisation" },
    { label: "Open Critical issues", value: critical.length, hint: "Block approval" },
    { label: "Under review", value: underReview.length, hint: "Documents being checked" },
    { label: "Ready for approval", value: readyForApproval.length, hint: "Gates passed" },
  ];

  return (
    <Shell role={data?.role} active="dashboard">
      <main className="mx-auto max-w-6xl px-5 py-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-primary">Workspace</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink sm:text-3xl">Dashboard</h1>
            <p className="mt-1 text-sm text-ink-body">
              What needs a person today. Codes compare values. You decide.
            </p>
          </div>
          <Link
            href="/#new"
            className="inline-flex h-11 items-center rounded-md bg-primary px-4 text-sm font-semibold text-surface hover:bg-primary-hover"
          >
            New shipment
          </Link>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 flex items-center justify-between gap-4 rounded-md border border-critical bg-critical-bg px-4 py-3 text-sm text-critical"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => {
                setError(null);
                void load();
              }}
              className="font-semibold underline"
            >
              Try again
            </button>
          </div>
        )}

        {data === null && !error && (
          <p role="status" className="rounded-lg border border-line bg-surface px-5 py-8 text-sm text-ink-subtle">
            Loading the dashboard…
          </p>
        )}

        {data !== null && (
          <>
            <section aria-label="Summary" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {stats.map((stat) => (
                <div key={stat.label} className="rounded-lg border border-line bg-surface px-5 py-4">
                  <p className="text-xs font-semibold text-ink-subtle">{stat.label}</p>
                  <p className="tabular mt-2 text-3xl font-bold text-ink">{stat.value}</p>
                  <p className="mt-1 text-xs text-ink-subtle">{stat.hint}</p>
                </div>
              ))}
            </section>

            <div className="mt-8 grid gap-6 lg:grid-cols-[3fr_2fr]">
              <section aria-labelledby="recent-title" className="rounded-lg border border-line bg-surface">
                <div className="flex items-center justify-between border-b border-line px-5 py-3">
                  <h2 id="recent-title" className="text-sm font-bold text-ink">
                    Recent shipments
                  </h2>
                  <Link href="/shipments" className="text-xs font-semibold text-primary underline">
                    View all
                  </Link>
                </div>
                {shipments.length === 0 ? (
                  <p className="px-5 py-8 text-sm text-ink-body">
                    No shipments yet. Create one, then upload the purchase order, invoice, packing list and transport
                    document.
                  </p>
                ) : (
                  <ul className="divide-y divide-line">
                    {shipments.slice(0, 5).map((shipment) => (
                      <li key={shipment.id}>
                        <Link
                          href={`/shipments/${shipment.id}`}
                          className="flex items-center justify-between gap-4 px-5 py-3 hover:bg-surface-muted"
                        >
                          <span>
                            <span className="block text-sm font-semibold text-ink">
                              {shipment.shipment_reference ?? "Untitled shipment"}
                            </span>
                            <span className="block text-xs text-ink-subtle">
                              Created {formatDate(shipment.created_at)}
                            </span>
                          </span>
                          <span className="whitespace-nowrap rounded-full bg-info-bg px-2.5 py-1 text-xs font-semibold text-info">
                            {statusLabel(shipment.status)}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section aria-labelledby="attention-title" className="rounded-lg border border-line bg-surface">
                <div className="border-b border-line px-5 py-3">
                  <h2 id="attention-title" className="text-sm font-bold text-ink">
                    Needs attention
                  </h2>
                </div>
                {attention.length === 0 ? (
                  <p className="px-5 py-8 text-sm text-ink-body">No open issues. Nothing waits for a person.</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {attention.map((issue) => {
                      const shipment = shipments.find((row) => row.id === issue.shipment_id);
                      return (
                        <li key={issue.id} className="px-5 py-3">
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded-full border px-2 py-0.5 text-xs font-bold ${
                                issue.severity === "critical"
                                  ? "border-critical bg-critical-bg text-critical"
                                  : "border-warning bg-warning-bg text-warning"
                              }`}
                            >
                              {issue.severity === "critical" ? "Critical" : "Warning"}
                            </span>
                            <span className="text-xs font-semibold text-ink-subtle">{issue.rule_code ?? "Rule"}</span>
                            {isOverdue(issue) && (
                              <span className="text-xs font-bold text-critical">Overdue</span>
                            )}
                          </div>
                          <Link
                            href={`/shipments/${issue.shipment_id}`}
                            className="mt-1 block text-sm font-semibold text-ink underline decoration-line hover:text-primary"
                          >
                            {shipment?.shipment_reference ?? "Shipment"}
                          </Link>
                          <p className="mt-1 line-clamp-2 text-xs text-ink-body">
                            {issue.explanation ?? "Open the shipment to see the compared values."}
                          </p>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>

            <section aria-labelledby="activity-title" className="mt-6 rounded-lg border border-line bg-surface">
              <div className="border-b border-line px-5 py-3">
                <h2 id="activity-title" className="text-sm font-bold text-ink">
                  Recent activity
                </h2>
              </div>
              {data.audit.length === 0 ? (
                <p className="px-5 py-6 text-sm text-ink-body">No activity recorded yet.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {data.audit.slice(0, 5).map((event) => (
                    <li key={event.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2 text-sm">
                      <span className="text-ink-body">{event.action.replace(/[._]/g, " ")}</span>
                      <span className="tabular text-xs text-ink-subtle">{formatDateTime(event.created_at)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </main>
    </Shell>
  );
}

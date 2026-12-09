"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Shell from "../components/shell";
import { apiFetch, ApiError } from "../../src/lib/api/client";
import {
  formatDate,
  isOpenIssue,
  isOverdue,
  statusLabel,
  type OverviewPayload,
} from "../../src/lib/ui/overview";

export default function NotificationsPage() {
  const router = useRouter();
  const [data, setData] = useState<OverviewPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await apiFetch<OverviewPayload>("/api/overview"));
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        router.push("/sign-in");
        return;
      }
      setError(caught instanceof Error ? caught.message : "Could not load notifications.");
    }
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const shipments = data?.shipments ?? [];
  const referenceById = new Map(shipments.map((shipment) => [shipment.id, shipment.shipment_reference ?? "Shipment"]));
  const openIssues = (data?.issues ?? []).filter(isOpenIssue);

  const overdue = openIssues.filter(isOverdue);
  const unassignedCritical = openIssues.filter((issue) => issue.severity === "critical" && !issue.owner);
  const ready = shipments.filter((shipment) => shipment.status === "ready_for_approval");

  const groups = [
    {
      title: "Overdue issues",
      hint: "The due date has passed and the issue is still open.",
      items: overdue.map((issue) => ({
        id: issue.id,
        text: `${issue.rule_code ?? "Rule"} on ${referenceById.get(issue.shipment_id) ?? "a shipment"}`,
        detail: `Due ${formatDate(issue.due_at)}`,
        href: `/shipments/${issue.shipment_id}#issues`,
      })),
    },
    {
      title: "Critical issues with no owner",
      hint: "Assign an owner so the fix has a name.",
      items: unassignedCritical.map((issue) => ({
        id: issue.id,
        text: `${issue.rule_code ?? "Rule"} on ${referenceById.get(issue.shipment_id) ?? "a shipment"}`,
        detail: issue.explanation ?? "Open the shipment to see the values.",
        href: `/shipments/${issue.shipment_id}#issues`,
      })),
    },
    {
      title: "Waiting for approval",
      hint: "The gates pass. An approver must decide.",
      items: ready.map((shipment) => ({
        id: shipment.id,
        text: shipment.shipment_reference ?? "Untitled shipment",
        detail: statusLabel(shipment.status),
        href: `/shipments/${shipment.id}#report`,
      })),
    },
  ];

  const total = groups.reduce((sum, group) => sum + group.items.length, 0);

  return (
    <Shell role={data?.role} active="notifications">
      <main className="mx-auto max-w-4xl px-5 py-8">
        <div className="mb-6">
          <p className="text-xs font-semibold text-primary">Workspace</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink sm:text-3xl">Notifications</h1>
          <p className="mt-1 text-sm text-ink-body">
            {total === 0 ? "Nothing waits for a person." : `${total} item${total === 1 ? "" : "s"} need a person.`}
          </p>
        </div>

        {error && (
          <div role="alert" className="rounded-md border border-critical bg-critical-bg px-4 py-3 text-sm text-critical">
            {error}
          </div>
        )}

        {data === null && !error && (
          <p role="status" className="rounded-lg border border-line bg-surface px-5 py-8 text-sm text-ink-subtle">
            Loading notifications…
          </p>
        )}

        {data !== null && (
          <div className="space-y-5">
            {groups.map((group) => (
              <section key={group.title} className="rounded-lg border border-line bg-surface">
                <div className="border-b border-line px-5 py-3">
                  <h2 className="text-sm font-bold text-ink">
                    {group.title} <span className="text-ink-subtle">({group.items.length})</span>
                  </h2>
                  <p className="mt-0.5 text-xs text-ink-subtle">{group.hint}</p>
                </div>
                {group.items.length === 0 ? (
                  <p className="px-5 py-5 text-sm text-ink-body">Nothing here.</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {group.items.map((item) => (
                      <li key={item.id}>
                        <Link href={item.href} className="block px-5 py-3 hover:bg-surface-muted">
                          <p className="text-sm font-semibold text-ink">{item.text}</p>
                          <p className="mt-0.5 line-clamp-2 text-xs text-ink-body">{item.detail}</p>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
            <p className="text-xs text-ink-subtle">
              Email and push alerts are not built. This page reads the live data each time you open it.
            </p>
          </div>
        )}
      </main>
    </Shell>
  );
}

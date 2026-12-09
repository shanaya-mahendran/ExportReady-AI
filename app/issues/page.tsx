"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Shell from "../components/shell";
import { apiFetch, ApiError } from "../../src/lib/api/client";
import {
  formatDate,
  isOpenIssue,
  isOverdue,
  severityRank,
  type OverviewPayload,
  type Severity,
} from "../../src/lib/ui/overview";

type Filter = "all" | "critical" | "warning";

export default function ExceptionQueuePage() {
  const router = useRouter();
  const [data, setData] = useState<OverviewPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [dueAt, setDueAt] = useState("");
  const [assigning, setAssigning] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const payload = await apiFetch<OverviewPayload>("/api/overview");
      setData(payload);
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        router.push("/sign-in");
        return;
      }
      setError(caught instanceof Error ? caught.message : "Could not load the exception queue.");
    }
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function assignSelected() {
    if (selected.length === 0) return;
    setAssigning(true);
    setError(null);
    setNotice(null);
    try {
      const due = dueAt || new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
      const result = await apiFetch<{ updated: number }>("/api/issues/bulk", {
        method: "POST",
        body: JSON.stringify({
          ids: selected,
          due_at: new Date(`${due}T12:00:00`).toISOString(),
        }),
      });
      setNotice(`${result.updated} issue(s) assigned to you, due ${due}.`);
      setSelected([]);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not assign the issues.");
    } finally {
      setAssigning(false);
    }
  }

  const referenceById = useMemo(() => {
    const map = new Map<string, string>();
    for (const shipment of data?.shipments ?? []) {
      map.set(shipment.id, shipment.shipment_reference ?? "Untitled shipment");
    }
    return map;
  }, [data]);

  const openIssues = (data?.issues ?? []).filter(isOpenIssue);
  const rows = openIssues
    .filter((issue) => (filter === "all" ? true : issue.severity === (filter as Severity)))
    .filter((issue) => (overdueOnly ? isOverdue(issue) : true))
    .filter((issue) => {
      if (!query.trim()) return true;
      const haystack = `${referenceById.get(issue.shipment_id) ?? ""} ${issue.rule_code ?? ""} ${
        issue.explanation ?? ""
      }`.toLowerCase();
      return haystack.includes(query.trim().toLowerCase());
    })
    .sort((left, right) => severityRank(left) - severityRank(right));

  return (
    <Shell role={data?.role} active="issues">
      <main className="mx-auto max-w-6xl px-5 py-8">
        <div className="mb-5">
          <p className="text-xs font-semibold text-primary">Workspace</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink sm:text-3xl">Exception queue</h1>
          <p className="mt-1 text-sm text-ink-body">
            Every open issue in this organisation. Assign an owner, then fix the source document.
          </p>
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
            Loading issues…
          </p>
        )}

        {data !== null && (
          <>
            <div className="mb-4 flex flex-wrap items-end gap-4 rounded-lg border border-line bg-surface px-4 py-3">
              <label className="text-sm font-semibold text-ink-body">
                Search
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Shipment, rule or text"
                  className="mt-1 block h-10 w-56 rounded-md border border-line bg-surface px-3 text-sm font-normal text-ink"
                />
              </label>
              <fieldset className="text-sm font-semibold text-ink-body">
                <legend className="mb-1">Severity</legend>
                <div className="flex gap-1">
                  {(["all", "critical", "warning"] as Filter[]).map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setFilter(value)}
                      aria-pressed={filter === value}
                      className={`h-10 rounded-md border px-3 text-sm font-semibold capitalize ${
                        filter === value
                          ? "border-primary bg-info-bg text-primary"
                          : "border-line bg-surface text-ink-body"
                      }`}
                    >
                      {value}
                    </button>
                  ))}
                </div>
              </fieldset>
              <label className="inline-flex h-10 items-center gap-2 text-sm font-semibold text-ink-body">
                <input
                  type="checkbox"
                  checked={overdueOnly}
                  onChange={(event) => setOverdueOnly(event.target.checked)}
                  className="h-4 w-4"
                />
                Overdue only
              </label>
              <p className="ml-auto text-xs text-ink-subtle">
                {rows.length} of {openIssues.length} open
              </p>
            </div>

            {rows.length > 0 && (
              <div className="mb-3 flex flex-wrap items-end gap-3 rounded-lg border border-line bg-surface px-4 py-3">
                <p className="text-sm font-semibold text-ink">
                  {selected.length === 0 ? "Select issues to assign them in one step" : `${selected.length} selected`}
                </p>
                <label className="text-sm font-semibold text-ink-body">
                  Due date
                  <input
                    type="date"
                    value={dueAt}
                    onChange={(event) => setDueAt(event.target.value)}
                    aria-describedby="due-help"
                    className="ml-2 h-9 rounded-md border border-line bg-surface px-2 text-sm font-normal text-ink"
                  />
                </label>
                <p id="due-help" className="text-xs text-ink-subtle">
                  Leave empty for three days from today.
                </p>
                <button
                  type="button"
                  onClick={() => void assignSelected()}
                  disabled={selected.length === 0 || assigning}
                  className="h-9 rounded-md bg-primary px-3 text-sm font-semibold text-surface disabled:opacity-50"
                >
                  {assigning ? "Assigning…" : "Assign to me"}
                </button>
                {selected.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelected([])}
                    className="h-9 rounded-md border border-line px-3 text-sm font-semibold text-ink-body"
                  >
                    Clear
                  </button>
                )}
              </div>
            )}

            {notice && (
              <p role="status" className="mb-3 rounded-md border border-success bg-success-bg px-4 py-3 text-sm text-success">
                {notice}
              </p>
            )}

            {rows.length === 0 ? (
              <div className="rounded-lg border border-line bg-surface px-5 py-10 text-center">
                <h2 className="text-base font-semibold text-ink">No issues match this filter</h2>
                <p className="mt-1 text-sm text-ink-body">
                  Clear the filter or run the checks again from a shipment.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-line bg-surface">
                <table className="w-full min-w-[720px] text-left text-sm">
                  <thead className="bg-surface-muted text-xs font-bold text-ink-subtle">
                    <tr>
                      <th className="px-4 py-3">
                        <input
                          type="checkbox"
                          aria-label="Select all issues"
                          checked={rows.length > 0 && selected.length === rows.length}
                          onChange={(event) => setSelected(event.target.checked ? rows.map((issue) => issue.id) : [])}
                          className="h-4 w-4"
                        />
                      </th>
                      <th className="px-4 py-3">Severity</th>
                      <th className="px-4 py-3">Rule</th>
                      <th className="px-4 py-3">Shipment</th>
                      <th className="px-4 py-3">What is wrong</th>
                      <th className="px-4 py-3">Owner</th>
                      <th className="px-4 py-3">Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {rows.map((issue) => (
                      <tr key={issue.id} className="align-top">
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            aria-label={`Select ${issue.rule_code ?? "issue"}`}
                            checked={selected.includes(issue.id)}
                            onChange={(event) =>
                              setSelected((current) =>
                                event.target.checked
                                  ? [...current, issue.id]
                                  : current.filter((id) => id !== issue.id),
                              )
                            }
                            className="h-4 w-4"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-bold ${
                              issue.severity === "critical"
                                ? "border-critical bg-critical-bg text-critical"
                                : "border-warning bg-warning-bg text-warning"
                            }`}
                          >
                            {issue.severity === "critical" ? "Critical" : "Warning"}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-ink-body">{issue.rule_code ?? "—"}</td>
                        <td className="px-4 py-3">
                          <Link
                            href={`/shipments/${issue.shipment_id}#issues`}
                            className="font-semibold text-primary underline decoration-line"
                          >
                            {referenceById.get(issue.shipment_id) ?? "Shipment"}
                          </Link>
                        </td>
                        <td className="max-w-[320px] px-4 py-3 text-ink-body">
                          <span className="line-clamp-2">
                            {issue.explanation ?? "Open the shipment to see the compared values."}
                          </span>
                          {issue.explanation ? null : (
                            <span className="mt-1 block text-xs text-ink-subtle">No explanation stored.</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-ink-body">{issue.owner ? "Assigned" : "Unassigned"}</td>
                        <td className="px-4 py-3">
                          <span className="tabular text-ink-body">{formatDate(issue.due_at)}</span>
                          {isOverdue(issue) && <span className="ml-2 text-xs font-bold text-critical">Overdue</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <p className="mt-4 text-xs text-ink-subtle">
              Assignment sets you as the owner. Open a shipment to give the issue to another person.
            </p>
          </>
        )}
      </main>
    </Shell>
  );
}

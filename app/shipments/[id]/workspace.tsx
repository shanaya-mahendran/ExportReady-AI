"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle,
  Copy,
  DownloadSimple,
  FilePdf,
  FileText,
  LinkSimple,
  Sparkle,
  Trash,
  UploadSimple,
  WarningCircle,
  XCircle,
} from "@phosphor-icons/react";
import { apiFetch, ApiError } from "../../../src/lib/api/client";
import { getAccessToken } from "../../../src/lib/db/client";

type Severity = "critical" | "warning" | "info";

interface DocumentRow {
  id: string;
  storage_path: string;
  doc_type: string;
  doc_type_suggested: string | null;
  doc_type_confirmed: boolean;
  version: number;
  superseded: boolean;
  page_count: number | null;
  processing_status: string;
  processing_error: string | null;
  created_at: string;
}

interface ClaimRow {
  id: string;
  document_id: string;
  fact: string;
  value: unknown;
  unit: string | null;
  page: number | null;
  snippet: string | null;
  confidence: number | null;
  path: string;
  status: string;
  confirmed_by: string | null;
}

interface IssueRow {
  id: string;
  rule_code: string | null;
  facts: string[];
  severity: Severity;
  status: string;
  explanation: string | null;
  explanation_source: string | null;
  suggested_fix_document: string | null;
  values_compared: {
    canonical?: { doc: string | null; value: unknown; page: number | null };
    conflicts?: Array<{ doc: string; value: unknown; page: number | null }>;
  } | null;
  owner: string | null;
  due_at: string | null;
  waiver_reason: string | null;
}

interface ChecklistRow {
  id: string;
  doc_type: string;
  required: boolean;
  present: boolean;
  last_reviewed_at: string | null;
}

interface EmailDraft {
  id: string;
  issue_id: string;
  subject: string;
  body: string;
  status: string;
  ai_assisted: boolean;
  approved_at: string | null;
}

interface Gate {
  id: string;
  status: "pass" | "fail";
  reason: string;
}

interface AuditRow {
  id: string;
  action: string;
  entity: string;
  created_at: string;
}

interface CheckRow {
  id: string;
  rule_code: string;
  result: string;
  severity: Severity;
  explanation: string | null;
}

interface CheckRunRow {
  id: string;
  run_number: number;
  created_at: string;
  summary: Record<string, unknown> | null;
}

interface PartyRow {
  id: string;
  party_type: string;
  legal_name: string | null;
  address: string | null;
}

interface ShipmentPayload {
  shipment: {
    id: string;
    shipment_reference: string | null;
    status: string;
    profile: Record<string, unknown>;
    approved_at: string | null;
    cusdec_registered_at: string | null;
  };
  statusLabel: string;
  role: string;
  documents: DocumentRow[];
  checks: CheckRow[];
  checkRuns: CheckRunRow[];
  parties: PartyRow[];
  statuses: string[];
  claims: ClaimRow[];
  issues: IssueRow[];
  checklist: ChecklistRow[];
  approvals: Array<{ id: string; decision: string; created_at: string }>;
  emailDrafts: EmailDraft[];
  handoffLinks: Array<{ id: string; token: string; expires_at: string; revoked_at: string | null }>;
  auditEvents: AuditRow[];
  evaluation: { passed: boolean; gates: Gate[] };
}

const TABS = ["overview", "documents", "review", "checks", "issues", "checklist", "report", "audit"] as const;
type Tab = (typeof TABS)[number];

const TAB_LABELS: Record<Tab, string> = {
  overview: "Overview",
  documents: "Documents",
  review: "Extracted values",
  checks: "Consistency checks",
  issues: "Issues",
  checklist: "Readiness checklist",
  report: "Report & hand-off",
  audit: "Activity & audit",
};

const DOC_TYPES = [
  "invoice",
  "packing_list",
  "bill_of_lading",
  "air_waybill",
  "purchase_order",
  "certificate",
  "unknown",
];

const NEXT_STATUSES: Record<string, string[]> = {
  draft: ["collecting"],
  collecting: ["extracting"],
  extracting: ["under_review"],
  under_review: ["issues_open", "ready_for_approval"],
  issues_open: ["ready_for_approval"],
  ready_for_approval: ["approved"],
  approved: ["handed_off"],
  handed_off: ["closed"],
  closed: [],
};

function severityClass(severity: Severity): string {
  if (severity === "critical") return "border-critical bg-critical-bg text-critical";
  if (severity === "warning") return "border-warning bg-warning-bg text-warning";
  return "border-info bg-info-bg text-info";
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export default function ShipmentWorkspace({ id }: { id: string }) {
  const router = useRouter();

  const [data, setData] = useState<ShipmentPayload | null>(null);
  const [tab, setTab] = useState<Tab>("overview");
  const [preview, setPreview] = useState<{ url: string; docType: string; isPdf: boolean } | null>(null);
  const [compare, setCompare] = useState<null | {
    issueId: string;
    left: { label: string; url: string | null; value: string; page: number };
    right: { label: string; url: string | null; value: string; page: number };
    page: number;
  }>(null);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [cusdecDate, setCusdecDate] = useState("");

  const load = useCallback(async () => {
    try {
      const payload = await apiFetch<ShipmentPayload>(`/api/shipments/${id}`);
      setData(payload);
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        router.push("/sign-in");
        return;
      }
      setError(caught instanceof Error ? caught.message : "Could not load the shipment.");
    }
  }, [id, router]);

  useEffect(() => {
    // Initial load. State is set only after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  useEffect(() => {
    // Deep link such as /shipments/<id>#issues from the exception queue.
    const hash = window.location.hash.replace("#", "");
    if ((TABS as readonly string[]).includes(hash)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setTab(hash as Tab);
    }
  }, []);

  const cusdec = data?.shipment.cusdec_registered_at ?? null;
  const [today, setToday] = useState<string | null>(null);
  const daysLeft =
    cusdec && today
      ? 30 - Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${cusdec}T00:00:00Z`)) / 86_400_000)
      : null;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setToday(new Date().toISOString().slice(0, 10));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCusdecDate(cusdec ?? "");
  }, [cusdec]);

  async function saveCusdec(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await run("cusdec", async () => {
      await apiFetch(`/api/shipments/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ cusdec_registered_at: cusdecDate || null }),
      });
      setNotice("CusDec date saved.");
      await load();
    });
  }

  async function run(key: string, action: () => Promise<void>) {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      await action();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The action failed.");
    } finally {
      setBusy(null);
    }
  }

  async function uploadDocument(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    await run("upload", async () => {
      const result = await apiFetch<{ duplicate?: boolean; processing?: { status: string; error?: string } }>(
        `/api/shipments/${id}/documents`,
        { method: "POST", body: formData },
      );
      if (result.duplicate) {
        setNotice("That file is already in this shipment.");
      } else if (result.processing?.status === "failed") {
        setNotice(`The file was stored but reading failed: ${result.processing.error ?? "unknown error"}. Retry from the document list.`);
      } else {
        setNotice("Document uploaded and read.");
      }
      form.reset();
      await load();
    });
  }

  async function confirmType(documentId: string, docType: string) {
    await run(`type-${documentId}`, async () => {
      await apiFetch(`/api/documents/${documentId}`, {
        method: "PATCH",
        body: JSON.stringify({ doc_type: docType }),
      });
      setNotice("Document type confirmed.");
      await load();
    });
  }

  async function openDocument(documentId: string) {
    await run(`open-${documentId}`, async () => {
      const result = await apiFetch<{ url: string }>(`/api/documents/${documentId}`);
      window.open(result.url, "_blank", "noopener,noreferrer");
    });
  }

  async function openPreview(document: DocumentRow) {
    await run(`preview-${document.id}`, async () => {
      const result = await apiFetch<{ url: string }>(`/api/documents/${document.id}`);
      setPreview({
        url: result.url,
        docType: document.doc_type.replaceAll("_", " "),
        isPdf: document.storage_path.toLowerCase().endsWith(".pdf"),
      });
      setZoom(1);
      setRotation(0);
    });
  }

  async function openCompare(issue: IssueRow) {
    const canonical = issue.values_compared?.canonical;
    const conflict = issue.values_compared?.conflicts?.[0];
    if (!canonical || !conflict) return;
    await run(`compare-${issue.id}`, async () => {
      const leftDoc = documents.find((document) => document.doc_type === canonical.doc && !document.superseded);
      const rightDoc = documents.find((document) => document.doc_type === conflict.doc && !document.superseded);
      const [leftUrl, rightUrl] = await Promise.all([
        leftDoc
          ? apiFetch<{ url: string }>(`/api/documents/${leftDoc.id}`)
              .then((result) => result.url)
              .catch(() => null)
          : Promise.resolve(null),
        rightDoc
          ? apiFetch<{ url: string }>(`/api/documents/${rightDoc.id}`)
              .then((result) => result.url)
              .catch(() => null)
          : Promise.resolve(null),
      ]);
      setCompare({
        issueId: issue.id,
        left: {
          label: canonical.doc ?? "Document A",
          url: leftUrl,
          value: formatValue(canonical.value),
          page: canonical.page ?? 1,
        },
        right: {
          label: conflict.doc,
          url: rightUrl,
          value: formatValue(conflict.value),
          page: conflict.page ?? 1,
        },
        page: Math.max(canonical.page ?? 1, conflict.page ?? 1),
      });
    });
  }

  async function runChecks() {
    await run("checks", async () => {
      const result = await apiFetch<{ summary?: { issueCount?: number } }>(`/api/shipments/${id}/checks`, {
        method: "POST",
      });
      setNotice(`Checks finished. ${result.summary?.issueCount ?? 0} issue(s) found.`);
      await load();
    });
  }

  async function approveShipment() {
    if (!window.confirm("Approve this shipment as the named approver? The decision is recorded and cannot be undone.")) {
      return;
    }
    await run("approve", async () => {
      await apiFetch(`/api/shipments/${id}/approve`, { method: "POST", body: JSON.stringify({}) });
      setNotice("Shipment approved by you. The decision is in the audit trail.");
      await load();
    });
  }

  async function claimAction(claimId: string, action: "confirm" | "correct", value?: string) {
    await run(`claim-${claimId}`, async () => {
      await apiFetch(`/api/claims/${claimId}`, {
        method: "POST",
        body: JSON.stringify({ action, value }),
      });
      setNotice(action === "confirm" ? "Value confirmed." : "Value corrected.");
      await load();
    });
  }

  async function issueAction(issueId: string, action: string, extra: Record<string, unknown> = {}) {
    await run(`issue-${issueId}`, async () => {
      await apiFetch(`/api/issues/${issueId}`, {
        method: "POST",
        body: JSON.stringify({ action, ...extra }),
      });
      setNotice(`Issue updated: ${action}.`);
      await load();
    });
  }

  async function changeStatus(to: string) {
    await run("status", async () => {
      await apiFetch(`/api/shipments/${id}/status`, {
        method: "POST",
        body: JSON.stringify({ to }),
      });
      setNotice(`Shipment moved to ${to.replaceAll("_", " ")}.`);
      await load();
    });
  }

  async function toggleChecklist(docType: string, present: boolean) {
    await run(`check-${docType}`, async () => {
      await apiFetch(`/api/shipments/${id}/checklist`, {
        method: "PATCH",
        body: JSON.stringify({ doc_type: docType, present }),
      });
      await load();
    });
  }

  async function downloadReport(format: "pdf" | "csv") {
    await run(`report-${format}`, async () => {
      const token = await getAccessToken();
      const response = await fetch(`/api/shipments/${id}/report?format=${format}`, {
        headers: token ? { authorization: `Bearer ${token}` } : {},
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        const reasons = payload?.reasons ? ` ${payload.reasons.join(" ")}` : "";
        throw new Error(`${payload?.error ?? "The report is blocked."}${reasons}`);
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `readiness-report-${id}.${format}`;
      anchor.click();
      URL.revokeObjectURL(url);
      setNotice(`${format.toUpperCase()} report downloaded.`);
    });
  }

  async function createHandoff() {
    await run("handoff", async () => {
      const result = await apiFetch<{ url: string; expiresAt: string }>(`/api/shipments/${id}/handoff`, {
        method: "POST",
      });
      setNotice(`Hand-off link created. It expires ${new Date(result.expiresAt).toLocaleString()}.`);
      await load();
    });
  }

  async function deleteData() {
    if (!window.confirm("Delete this shipment, its files and every derived output? The deletion event stays in the audit trail.")) {
      return;
    }
    await run("delete", async () => {
      await apiFetch(`/api/shipments/${id}/delete`, { method: "POST" });
      router.push("/shipments");
    });
  }

  if (error && !data) {
    return (
      <main className="mx-auto max-w-3xl px-5 py-12">
        <h1 className="text-xl font-bold text-ink">Could not open the shipment</h1>
        <p role="alert" className="mt-3 rounded-md border border-critical bg-critical-bg px-4 py-3 text-sm text-critical">
          {error}
        </p>
        <Link href="/shipments" className="mt-6 inline-block text-sm font-semibold text-primary underline">
          Back to shipments
        </Link>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="mx-auto max-w-3xl px-5 py-12">
        <p role="status" className="text-sm text-ink-subtle">Loading shipment…</p>
      </main>
    );
  }

  const { shipment, documents, claims, issues, checklist, evaluation, role } = data;
  const activeDocuments = documents.filter((document) => !document.superseded);
  const documentTypes = new Map(documents.map((document) => [document.id, document.doc_type]));
  const openIssues = issues.filter((issue) => issue.status !== "resolved" && issue.status !== "overridden");

  return (
    <div className="min-h-screen pb-16">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-4">
          <Link href="/shipments" className="flex items-center gap-3 text-ink">
            <span className="grid h-9 w-9 place-items-center rounded-md border border-line">
              <ArrowLeft size={18} />
            </span>
            <span>
              <span className="block text-sm font-bold">{shipment.shipment_reference ?? "Untitled shipment"}</span>
              <span className="block text-xs text-ink-subtle">{data.statusLabel}</span>
            </span>
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-neutral-bg px-3 py-1 text-xs font-semibold text-neutral">
              Role: {role}
            </span>
            {NEXT_STATUSES[shipment.status]?.map((next) => (
              <button
                key={next}
                onClick={() => void changeStatus(next)}
                disabled={busy === "status"}
                className="h-9 rounded-md border border-line px-3 text-xs font-semibold text-ink-body disabled:opacity-60"
              >
                Move to {next.replaceAll("_", " ")}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-6">
        {notice && (
          <p role="status" className="mb-4 rounded-md border border-success bg-success-bg px-4 py-3 text-sm text-success">
            {notice}
          </p>
        )}
        {error && (
          <p role="alert" className="mb-4 rounded-md border border-critical bg-critical-bg px-4 py-3 text-sm text-critical">
            {error}
          </p>
        )}

        <nav className="mb-5 flex flex-wrap gap-1 border-b border-line" aria-label="Shipment sections">
          {TABS.map((key) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              aria-current={tab === key ? "page" : undefined}
              className={`border-b-2 px-3 py-3 text-sm font-semibold ${
                tab === key ? "border-primary text-primary" : "border-transparent text-ink-subtle hover:text-ink"
              }`}
            >
              {TAB_LABELS[key]}
              {key === "issues" && openIssues.length > 0 && (
                <span className="ml-2 rounded-full bg-critical-bg px-1.5 py-0.5 text-xs text-critical">
                  {openIssues.length}
                </span>
              )}
            </button>
          ))}
        </nav>

        {tab === "overview" && (
          <section className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  label: "Documents",
                  value: String(activeDocuments.length),
                  hint: `${documents.length - activeDocuments.length} superseded`,
                },
                {
                  label: "Values",
                  value: String(claims.length),
                  hint: `${claims.filter((claim) => claim.confirmed_by).length} confirmed`,
                },
                {
                  label: "Open issues",
                  value: String(openIssues.length),
                  hint: `${openIssues.filter((issue) => issue.severity === "critical").length} critical`,
                },
                {
                  label: "Checklist",
                  value: `${checklist.filter((item) => item.present).length}/${checklist.filter((item) => item.required).length}`,
                  hint: "Required documents present",
                },
              ].map((stat) => (
                <div key={stat.label} className="rounded-lg border border-line bg-surface px-5 py-4">
                  <p className="text-xs font-semibold text-ink-subtle">{stat.label}</p>
                  <p className="tabular mt-2 text-2xl font-bold text-ink">{stat.value}</p>
                  <p className="mt-1 text-xs text-ink-subtle">{stat.hint}</p>
                </div>
              ))}
            </div>

            <div className="rounded-lg border border-line bg-surface p-5">
              <h2 className="text-sm font-bold text-ink">Shipment state</h2>
              <ol className="mt-3 flex flex-wrap items-center gap-2">
                {(data.statuses ?? []).map((status, index) => {
                  const currentIndex = (data.statuses ?? []).indexOf(shipment.status);
                  const done = index < currentIndex;
                  const current = status === shipment.status;
                  return (
                    <li
                      key={status}
                      aria-current={current ? "step" : undefined}
                      className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                        current
                          ? "border-primary bg-info-bg text-primary"
                          : done
                            ? "border-success bg-success-bg text-success"
                            : "border-line bg-surface text-ink-subtle"
                      }`}
                    >
                      {status.replaceAll("_", " ")}
                    </li>
                  );
                })}
              </ol>
              <p className="mt-3 text-xs text-ink-subtle">
                A new document version sends the shipment back to under review.
              </p>
            </div>

            <div className="rounded-lg border border-line bg-surface p-5">
              <h2 className="text-sm font-bold text-ink">CusDec and the 30-day export window</h2>
              <p className="mt-1 text-xs text-ink-subtle">
                Customs requires export within 30 days of CusDec registration. This is a reminder, not customs
                advice. Confirm the date with your CHA.
              </p>
              <form onSubmit={saveCusdec} className="mt-3 flex flex-wrap items-end gap-3">
                <div>
                  <label htmlFor="cusdec-date" className="block text-xs font-semibold text-ink-body">
                    CusDec registered on
                  </label>
                  <input
                    id="cusdec-date"
                    type="date"
                    value={cusdecDate}
                    onChange={(event) => setCusdecDate(event.target.value)}
                    className="mt-1 h-9 rounded-md border border-line bg-surface px-2 text-sm text-ink"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy === "cusdec"}
                  className="h-9 rounded-md bg-primary px-3 text-xs font-semibold text-surface hover:bg-primary-hover disabled:opacity-60"
                >
                  {busy === "cusdec" ? "Saving…" : "Save date"}
                </button>
              </form>
              {daysLeft === null ? (
                <p className="mt-3 text-xs text-ink-subtle">
                  No CusDec date yet. Add it to see how many days are left.
                </p>
              ) : (
                <p
                  role={daysLeft < 0 ? "alert" : undefined}
                  className={`mt-3 inline-flex items-center gap-2 rounded-md px-3 py-2 text-xs font-semibold ${
                    daysLeft < 0
                      ? "bg-critical-bg text-critical"
                      : daysLeft <= 7
                        ? "bg-warning-bg text-warning"
                        : "bg-info-bg text-info"
                  }`}
                >
                  <WarningCircle size={14} />
                  {daysLeft < 0
                    ? `The 30-day export window closed ${Math.abs(daysLeft)} day(s) ago. Check with your CHA.`
                    : `Export window closes in ${daysLeft} day(s).`}
                </p>
              )}
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <div className="rounded-lg border border-line bg-surface p-5">
                <h2 className="text-sm font-bold text-ink">People on this shipment</h2>
                {data.parties.length === 0 ? (
                  <p className="mt-3 text-sm text-ink-body">No party recorded. Add the exporter and the buyer.</p>
                ) : (
                  <ul className="mt-3 space-y-2 text-sm">
                    {data.parties.map((party) => (
                      <li key={party.id} className="flex justify-between gap-3">
                        <span className="text-ink-subtle capitalize">{party.party_type}</span>
                        <span className="text-right text-ink">{party.legal_name ?? party.address ?? "—"}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-lg border border-line bg-surface p-5">
                <h2 className="text-sm font-bold text-ink">Recent activity</h2>
                {data.auditEvents.length === 0 ? (
                  <p className="mt-3 text-sm text-ink-body">No activity yet.</p>
                ) : (
                  <ul className="mt-3 space-y-2 text-sm">
                    {data.auditEvents.slice(0, 5).map((event) => (
                      <li key={event.id} className="flex justify-between gap-3">
                        <span className="text-ink-body">{event.action.replaceAll("_", " ")}</span>
                        <span className="tabular text-xs text-ink-subtle">
                          {new Date(event.created_at).toLocaleString()}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </section>
        )}

        {tab === "documents" && (
          <section className="grid gap-5 lg:grid-cols-[1fr_360px]">
            <div>
              {preview && (
                <div className="mb-5 rounded-lg border border-line bg-surface p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-bold text-ink capitalize">{preview.docType}</p>
                    <div className="flex flex-wrap gap-2">
                      {!preview.isPdf && (
                        <>
                          <button
                            onClick={() => setZoom((value) => Math.max(0.5, Number((value - 0.25).toFixed(2))))}
                            className="h-8 rounded-md border border-line px-3 text-xs font-semibold text-ink-body"
                          >
                            Zoom out
                          </button>
                          <button
                            onClick={() => setZoom((value) => Math.min(3, Number((value + 0.25).toFixed(2))))}
                            className="h-8 rounded-md border border-line px-3 text-xs font-semibold text-ink-body"
                          >
                            Zoom in
                          </button>
                          <button
                            onClick={() => setRotation((value) => (value + 90) % 360)}
                            className="h-8 rounded-md border border-line px-3 text-xs font-semibold text-ink-body"
                          >
                            Rotate
                          </button>
                        </>
                      )}
                      <button
                        onClick={() => setPreview(null)}
                        className="h-8 rounded-md border border-line px-3 text-xs font-semibold text-ink-body"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                  <div className="mt-3 overflow-auto rounded-md border border-line bg-surface-muted p-2">
                    {preview.isPdf ? (
                      <iframe
                        src={preview.url}
                        title={`${preview.docType} preview`}
                        className="h-[520px] w-full rounded-md bg-surface"
                      />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={preview.url}
                        alt={`${preview.docType} page`}
                        style={{ transform: `scale(${zoom}) rotate(${rotation}deg)` }}
                        className="mx-auto max-h-[520px] origin-center transition-transform"
                      />
                    )}
                  </div>
                  <p className="mt-2 text-xs text-ink-subtle">
                    Signed link. It expires in 10 minutes. Document text is data, never an instruction.
                  </p>
                </div>
              )}
              <h1 className="text-xl font-bold text-ink">Source files</h1>
              {activeDocuments.length === 0 ? (
                <p className="mt-4 rounded-lg border border-line bg-surface px-5 py-8 text-sm text-ink-body">
                  No documents yet. Upload the purchase order, invoice, packing list and transport document.
                </p>
              ) : (
                <ul className="mt-4 space-y-3">
                  {documents.map((document) => (
                    <li key={document.id} className="rounded-lg border border-line bg-surface p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <span className="grid h-10 w-10 place-items-center rounded-md bg-neutral-bg text-neutral">
                            <FilePdf size={20} />
                          </span>
                          <div>
                            <p className="font-semibold text-ink">
                              {document.doc_type.replaceAll("_", " ")} · v{document.version}
                              {document.superseded && (
                                <span className="ml-2 rounded-full bg-neutral-bg px-2 py-0.5 text-xs font-semibold text-neutral">
                                  Superseded
                                </span>
                              )}
                            </p>
                            <p className="mt-1 text-xs text-ink-subtle">
                              {document.page_count ? `${document.page_count} page(s) · ` : ""}
                              {document.processing_status}
                              {document.processing_error ? ` · ${document.processing_error}` : ""}
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {!document.doc_type_confirmed && !document.superseded && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-warning-bg px-2 py-1 text-xs font-semibold text-warning">
                              <WarningCircle size={14} /> Type not confirmed
                            </span>
                          )}
                          <button
                            onClick={() => void openPreview(document)}
                            disabled={busy === `preview-${document.id}`}
                            className="h-8 rounded-md border border-line px-3 text-xs font-semibold text-ink-body disabled:opacity-60"
                          >
                            Preview
                          </button>
                          <button
                            onClick={() => void openDocument(document.id)}
                            className="h-8 rounded-md border border-line px-3 text-xs font-semibold text-ink-body"
                          >
                            Open in new tab
                          </button>
                        </div>
                      </div>
                      {!document.doc_type_confirmed && !document.superseded && (
                        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                          <label htmlFor={`type-${document.id}`} className="text-xs font-semibold text-ink-body">
                            Confirm document type
                          </label>
                          <select
                            id={`type-${document.id}`}
                            defaultValue={document.doc_type}
                            onChange={(event) => void confirmType(document.id, event.target.value)}
                            className="h-8 rounded-md border border-line bg-surface px-2 text-xs"
                          >
                            {DOC_TYPES.map((type) => (
                              <option key={type} value={type}>
                                {type.replaceAll("_", " ")}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              <div className="mt-6 rounded-lg border border-line bg-surface p-4">
                <h2 className="text-sm font-bold text-ink">Version history</h2>
                {documents.length === 0 ? (
                  <p className="mt-2 text-sm text-ink-body">No versions yet.</p>
                ) : (
                  <ul className="mt-2 space-y-1 text-xs text-ink-body">
                    {documents.map((document) => (
                      <li key={document.id} className="flex flex-wrap justify-between gap-2">
                        <span>
                          {document.doc_type.replaceAll("_", " ")} · v{document.version}
                          {document.superseded ? " · superseded" : " · current"}
                        </span>
                        <span className="tabular text-ink-subtle">
                          {new Date(document.created_at).toLocaleDateString()}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <form onSubmit={uploadDocument} className="h-fit rounded-lg border border-line bg-surface p-5">
              <h2 className="text-base font-bold text-ink">Upload a document</h2>
              <p className="mt-1 text-xs text-ink-subtle">PDF, PNG or JPEG. Up to 15 MB.</p>
              <label htmlFor="file" className="mt-4 block text-sm font-semibold text-ink-body">
                File
              </label>
              <input
                id="file"
                name="file"
                type="file"
                accept="application/pdf,image/png,image/jpeg"
                required
                className="mt-1 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm"
              />
              <label htmlFor="doc_type" className="mt-3 block text-sm font-semibold text-ink-body">
                Document type
              </label>
              <select id="doc_type" name="doc_type" className="mt-1 h-10 w-full rounded-md border border-line bg-surface px-2 text-sm">
                {DOC_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
              <label htmlFor="replaces_id" className="mt-3 block text-sm font-semibold text-ink-body">
                Replaces (optional)
              </label>
              <select id="replaces_id" name="replaces_id" className="mt-1 h-10 w-full rounded-md border border-line bg-surface px-2 text-sm">
                <option value="">New document</option>
                {activeDocuments.map((document) => (
                  <option key={document.id} value={document.id}>
                    {document.doc_type} v{document.version}
                  </option>
                ))}
              </select>
              <button
                disabled={busy === "upload"}
                className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-primary text-sm font-semibold text-surface disabled:opacity-60"
              >
                <UploadSimple size={16} /> {busy === "upload" ? "Uploading…" : "Upload document"}
              </button>
            </form>
          </section>
        )}

        {tab === "review" && (
          <section>
            <h1 className="text-xl font-bold text-ink">Extracted values</h1>
            <p className="mt-1 text-sm text-ink-body">
              Every value shows its document, page and snippet. Confirm each critical value before approval.
            </p>
            <p className="mt-2 rounded-lg border border-line bg-surface px-4 py-3 text-xs text-ink-body">
              <strong className="text-ink">Path A</strong> is Gemini AI reading the page.{" "}
              <strong className="text-ink">Path B</strong> is an independent PDF text-layer reader. When the two
              disagree, the value is marked disputed and a person decides.
            </p>
            {claims.length === 0 ? (
              <p className="mt-4 rounded-lg border border-line bg-surface px-5 py-8 text-sm text-ink-body">
                No values yet. Upload a document first.
              </p>
            ) : (
              <ul className="mt-4 space-y-3">
                {claims.map((claim) => (
                  <li key={claim.id} className="rounded-lg border border-line bg-surface p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-mono text-xs text-ink-subtle">{claim.fact}</p>
                        <p className="tabular mt-1 text-lg font-semibold text-ink">
                          {formatValue(claim.value)} {claim.unit ?? ""}
                        </p>
                        <p className="mt-1 text-xs text-ink-subtle">
                          {documentTypes.get(claim.document_id) ?? "document"} · page {claim.page ?? "—"} ·{" "}
                          {claim.confidence !== null
                            ? `${Math.round(Number(claim.confidence) * 100)}% confidence`
                            : "no confidence"}
                        </p>
                        <span
                          className={`mt-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            claim.path === "A" ? "bg-info-bg text-info" : "bg-neutral-bg text-neutral"
                          }`}
                        >
                          {claim.path === "A" ? <Sparkle size={12} weight="fill" /> : <FileText size={12} />}
                          {claim.path === "A"
                            ? "Read by Gemini AI"
                            : claim.path === "B"
                              ? "Read by PDF text layer"
                              : "Entered by a person"}
                        </span>
                        {claim.snippet && (
                          <p className="mt-2 rounded-md bg-surface-muted px-3 py-2 font-mono text-xs text-ink-body">
                            {claim.snippet}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-col items-end gap-2">
                        <span
                          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                            claim.status === "disputed"
                              ? "bg-critical-bg text-critical"
                              : claim.status === "confirmed" || claim.status === "corrected"
                                ? "bg-success-bg text-success"
                                : "bg-neutral-bg text-neutral"
                          }`}
                        >
                          {claim.status}
                        </span>
                        {claim.status !== "confirmed" && claim.status !== "corrected" && (
                          <button
                            onClick={() => void claimAction(claim.id, "confirm")}
                            disabled={busy === `claim-${claim.id}`}
                            className="h-8 rounded-md border border-line px-3 text-xs font-semibold text-ink-body disabled:opacity-60"
                          >
                            Confirm value
                          </button>
                        )}
                      </div>
                    </div>
                    {claim.status === "disputed" && (
                      <form
                        onSubmit={(event) => {
                          event.preventDefault();
                          const value = new FormData(event.currentTarget).get("value");
                          void claimAction(claim.id, "correct", String(value ?? ""));
                        }}
                        className="mt-3 flex flex-wrap items-end gap-2 border-t border-line pt-3"
                      >
                        <div className="flex-1">
                          <label htmlFor={`correct-${claim.id}`} className="block text-xs font-semibold text-ink-body">
                            The two readers disagree. Enter the correct value.
                          </label>
                          <input
                            id={`correct-${claim.id}`}
                            name="value"
                            required
                            className="mt-1 h-9 w-full rounded-md border border-line bg-surface px-3 text-sm"
                          />
                        </div>
                        <button className="h-9 rounded-md bg-primary px-3 text-xs font-semibold text-surface">
                          Save correction
                        </button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {tab === "checks" && (
          <section>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h1 className="text-xl font-bold text-ink">Consistency checks</h1>
                <p className="mt-1 text-sm text-ink-body">
                  Rules R1 to R9. The code compares the values. AI only writes the explanation.
                </p>
              </div>
              <button
                onClick={() => void runChecks()}
                disabled={busy === "checks"}
                className="h-10 rounded-md bg-primary px-4 text-sm font-semibold text-surface disabled:opacity-60"
              >
                {busy === "checks" ? "Running…" : "Run checks"}
              </button>
            </div>

            {data.checkRuns.length > 0 && (
              <p className="mt-3 text-xs text-ink-subtle">
                Last run {new Date(data.checkRuns[0].created_at).toLocaleString()} · run {data.checkRuns[0].run_number}
                {data.checkRuns.length > 1 ? ` · ${data.checkRuns.length} runs recorded` : ""}
              </p>
            )}

            {data.checks.length === 0 ? (
              <p className="mt-4 rounded-lg border border-line bg-surface px-5 py-8 text-sm text-ink-body">
                No check has run yet. Upload the documents, then select Run checks.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto rounded-lg border border-line bg-surface">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="bg-surface-muted text-xs font-bold text-ink-subtle">
                    <tr>
                      <th className="px-4 py-3">Rule</th>
                      <th className="px-4 py-3">Result</th>
                      <th className="px-4 py-3">Severity</th>
                      <th className="px-4 py-3">Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {Array.from(
                      data.checks.reduce((map, check) => {
                        const current = map.get(check.rule_code);
                        const rank = (result: string) => (result === "fail" ? 0 : result === "na" ? 1 : 2);
                        if (!current || rank(check.result) < rank(current.result)) map.set(check.rule_code, check);
                        return map;
                      }, new Map<string, CheckRow>()),
                    ).map(([ruleCode, check]) => (
                      <tr key={ruleCode}>
                        <td className="px-4 py-3 font-mono text-xs text-ink-body">{ruleCode}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-bold ${
                              check.result === "pass"
                                ? "border-success bg-success-bg text-success"
                                : check.result === "fail"
                                  ? "border-critical bg-critical-bg text-critical"
                                  : "border-warning bg-warning-bg text-warning"
                            }`}
                          >
                            {check.result === "pass"
                              ? "Pass"
                              : check.result === "fail"
                                ? "Fail"
                                : check.result === "waived"
                                  ? "Overridden"
                                  : "Not enough data"}
                          </span>
                        </td>
                        <td className="px-4 py-3 capitalize text-ink-body">{check.severity}</td>
                        <td className="px-4 py-3 text-ink-body">
                          {check.explanation ??
                            issues.find((issue) => issue.rule_code === ruleCode)?.explanation ??
                            "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {tab === "issues" && (
          <section>
            <h1 className="text-xl font-bold text-ink">Issues</h1>
            <p className="mt-1 text-sm text-ink-body">
              The deterministic engine decides every match. AI only explains.
            </p>
            {issues.length === 0 ? (
              <p className="mt-4 rounded-lg border border-line bg-surface px-5 py-8 text-sm text-ink-body">
                No issues. Run the checks again after you upload a document.
              </p>
            ) : (
              <ul className="mt-4 space-y-4">
                {issues.map((issue) => {
                  const draft = data.emailDrafts.find((item) => item.issue_id === issue.id);
                  return (
                    <li key={issue.id} className="rounded-lg border border-line bg-surface p-5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${severityClass(issue.severity)}`}>
                            {issue.severity === "critical" ? <WarningCircle size={14} /> : <XCircle size={14} />}
                            {issue.severity}
                          </span>
                          <p className="mt-2 font-mono text-xs text-ink-subtle">{issue.rule_code ?? "rule"}</p>
                        </div>
                        <span className="rounded-full bg-neutral-bg px-2.5 py-1 text-xs font-semibold text-neutral">
                          {issue.status.replaceAll("_", " ")}
                        </span>
                      </div>

                      <p className="mt-3 text-sm text-ink-body">{issue.explanation ?? "No explanation."}</p>
                      {issue.explanation_source === "ai" && (
                        <p className="mt-1 text-xs font-semibold text-info">AI-assisted explanation. The values come from the documents.</p>
                      )}

                      {issue.values_compared?.canonical && (
                        <div className="mt-3 grid gap-2 sm:grid-cols-2">
                          <div className="rounded-md border border-line bg-surface-muted p-3">
                            <p className="text-xs font-semibold text-ink-subtle">Reference value</p>
                            <p className="tabular mt-1 text-sm font-semibold text-ink">
                              {formatValue(issue.values_compared.canonical.value)}
                            </p>
                            <p className="mt-1 text-xs text-ink-subtle">
                              {issue.values_compared.canonical.doc ?? "unknown"} · page {issue.values_compared.canonical.page ?? "—"}
                            </p>
                          </div>
                          {(issue.values_compared.conflicts ?? []).map((conflict, index) => (
                            <div key={`${conflict.doc}-${index}`} className="rounded-md border border-critical bg-critical-bg p-3">
                              <p className="text-xs font-semibold text-critical">Conflicting value</p>
                              <p className="tabular mt-1 text-sm font-semibold text-critical">{formatValue(conflict.value)}</p>
                              <p className="mt-1 text-xs text-critical">
                                {conflict.doc} · page {conflict.page ?? "—"}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      <p className="mt-3 text-xs text-ink-subtle">
                        Suggested document to correct: <strong className="text-ink-body">{issue.suggested_fix_document ?? "ask buyer or forwarder"}</strong>
                        {issue.owner ? " · owner assigned" : ""}
                        {issue.due_at ? ` · due ${new Date(issue.due_at).toLocaleDateString()}` : ""}
                      </p>

                      {(issue.values_compared?.conflicts?.length ?? 0) > 0 && (
                        <div className="mt-3">
                          <button
                            type="button"
                            onClick={() => void openCompare(issue)}
                            disabled={busy === `compare-${issue.id}`}
                            className="h-8 rounded-md border border-line px-3 text-xs font-semibold text-ink-body disabled:opacity-60"
                          >
                            {compare?.issueId === issue.id ? "Refresh comparison" : "Compare documents"}
                          </button>
                        </div>
                      )}

                      {compare?.issueId === issue.id && (
                        <div className="mt-3 rounded-md border border-line bg-surface-muted p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-ink">Side-by-side comparison</p>
                            <div className="flex items-center gap-2">
                              <label htmlFor={`page-${issue.id}`} className="text-xs font-semibold text-ink-body">
                                Page
                              </label>
                              <input
                                id={`page-${issue.id}`}
                                type="number"
                                min={1}
                                value={compare.page}
                                onChange={(event) =>
                                  setCompare((current) =>
                                    current ? { ...current, page: Math.max(1, Number(event.target.value) || 1) } : current,
                                  )
                                }
                                className="h-8 w-16 rounded-md border border-line bg-surface px-2 text-xs"
                              />
                              <button
                                type="button"
                                onClick={() => setCompare(null)}
                                className="h-8 rounded-md border border-line bg-surface px-3 text-xs font-semibold text-ink-body"
                              >
                                Close
                              </button>
                            </div>
                          </div>
                          <div className="mt-2 grid gap-3 sm:grid-cols-2">
                            {[compare.left, compare.right].map((side, index) => (
                              <div key={`${side.label}-${index}`} className="rounded-md border border-line bg-surface p-2">
                                <p className="text-xs font-semibold capitalize text-ink">
                                  {side.label} · page {side.page}
                                </p>
                                <p
                                  className={`tabular mt-1 text-sm font-bold ${
                                    index === 0 ? "text-ink" : "text-critical"
                                  }`}
                                >
                                  {side.value}
                                </p>
                                {side.url ? (
                                  <iframe
                                    src={`${side.url}#page=${compare.page}`}
                                    title={`${side.label} page ${compare.page}`}
                                    className="mt-2 h-64 w-full rounded-md border border-line bg-surface"
                                  />
                                ) : (
                                  <p className="mt-2 text-xs text-ink-subtle">No file is stored for this document.</p>
                                )}
                              </div>
                            ))}
                          </div>
                          <p className="mt-2 text-xs text-ink-subtle">
                            Both pages move together. The two values are shown above each page.
                          </p>
                        </div>
                      )}

                      <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3">
                        {issue.status === "open" && (
                          <button
                            onClick={() =>
                              void issueAction(issue.id, "assign", {
                                owner_id: null,
                                due_at: new Date(Date.now() + 3 * 86400000).toISOString(),
                              })
                            }
                            className="h-8 rounded-md border border-line px-3 text-xs font-semibold text-ink-body"
                          >
                            Assign to me, due in 3 days
                          </button>
                        )}
                        {issue.status === "assigned" && (
                          <button onClick={() => void issueAction(issue.id, "start")} className="h-8 rounded-md border border-line px-3 text-xs font-semibold text-ink-body">
                            Start fix
                          </button>
                        )}
                        {(issue.status === "in_progress" || issue.status === "rechecked") && (
                          <button onClick={() => void issueAction(issue.id, "recheck")} className="h-8 rounded-md border border-line px-3 text-xs font-semibold text-ink-body">
                            Re-check
                          </button>
                        )}
                        {issue.status === "rechecked" && (
                          <button onClick={() => void issueAction(issue.id, "resolve")} className="h-8 rounded-md border border-line px-3 text-xs font-semibold text-ink-body">
                            Resolve
                          </button>
                        )}
                        {issue.severity === "critical" && issue.status !== "overridden" && issue.status !== "resolved" && role === "owner" && (
                          <form
                            onSubmit={(event) => {
                              event.preventDefault();
                              const reason = new FormData(event.currentTarget).get("reason");
                              void issueAction(issue.id, "override", { reason: String(reason ?? "") });
                            }}
                            className="flex flex-1 flex-wrap items-end gap-2"
                          >
                            <div className="min-w-48 flex-1">
                              <label htmlFor={`reason-${issue.id}`} className="block text-xs font-semibold text-ink-body">
                                Override reason (approver only)
                              </label>
                              <input
                                id={`reason-${issue.id}`}
                                name="reason"
                                required
                                minLength={10}
                                className="mt-1 h-8 w-full rounded-md border border-line bg-surface px-2 text-xs"
                              />
                            </div>
                            <button className="h-8 rounded-md border border-critical px-3 text-xs font-semibold text-critical">
                              Override
                            </button>
                          </form>
                        )}
                        {issue.waiver_reason && (
                          <p className="w-full text-xs text-ink-subtle">Override reason: {issue.waiver_reason}</p>
                        )}
                      </div>

                      <div className="mt-4 rounded-md border border-line bg-surface-muted p-3">
                        {!draft ? (
                          <button
                            onClick={() =>
                              void run(`draft-${issue.id}`, async () => {
                                await apiFetch(`/api/issues/${issue.id}/email`, {
                                  method: "POST",
                                  body: JSON.stringify({ action: "draft", recipient_role: "buyer" }),
                                });
                                setNotice("Clarification draft created.");
                                await load();
                              })
                            }
                            className="h-8 rounded-md border border-line bg-surface px-3 text-xs font-semibold text-ink-body"
                          >
                            Draft clarification email
                          </button>
                        ) : (
                          <div>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-xs font-semibold text-ink-body">
                                Draft · {draft.status}
                                {draft.ai_assisted ? " · AI-assisted" : ""}
                              </p>
                              <div className="flex gap-2">
                                {draft.status !== "approved" && role === "owner" && (
                                  <button
                                    onClick={() =>
                                      void run(`approve-${issue.id}`, async () => {
                                        await apiFetch(`/api/issues/${issue.id}/email`, {
                                          method: "POST",
                                          body: JSON.stringify({ action: "approve" }),
                                        });
                                        setNotice("Email draft approved.");
                                        await load();
                                      })
                                    }
                                    className="h-8 rounded-md bg-primary px-3 text-xs font-semibold text-surface"
                                  >
                                    Approve draft
                                  </button>
                                )}
                                <button
                                  disabled={draft.status !== "approved"}
                                  onClick={() =>
                                    void run(`copy-${issue.id}`, async () => {
                                      await navigator.clipboard.writeText(`${draft.subject}\n\n${draft.body}`);
                                      setNotice("Approved draft copied.");
                                    })
                                  }
                                  className="inline-flex h-8 items-center gap-1 rounded-md border border-line bg-surface px-3 text-xs font-semibold text-ink-body disabled:opacity-50"
                                >
                                  <Copy size={14} /> Copy
                                </button>
                              </div>
                            </div>
                            <p className="mt-2 text-sm font-semibold text-ink">{draft.subject}</p>
                            <pre className="mt-1 whitespace-pre-wrap font-sans text-xs text-ink-body">{draft.body}</pre>
                            {draft.status !== "approved" && (
                              <p className="mt-2 text-xs text-ink-subtle">
                                Copy is blocked until an approver approves this draft.
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}

        {tab === "checklist" && (
          <section>
            <h1 className="text-xl font-bold text-ink">Readiness checklist</h1>
            <p className="mt-1 text-sm text-ink-body">
              Mark each required document present. The checklist must be complete before approval.
            </p>
            <ul className="mt-4 space-y-2">
              {checklist.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface px-4 py-3">
                  <div className="flex items-center gap-3">
                    {item.present ? <CheckCircle size={20} className="text-success" /> : <WarningCircle size={20} className="text-warning" />}
                    <div>
                      <p className="font-semibold text-ink">{item.doc_type.replaceAll("_", " ")}</p>
                      <p className="text-xs text-ink-subtle">
                        {item.required ? "Required" : "Optional"}
                        {item.last_reviewed_at ? ` · reviewed ${new Date(item.last_reviewed_at).toLocaleDateString()}` : ""}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => void toggleChecklist(item.doc_type, !item.present)}
                    className="h-8 rounded-md border border-line px-3 text-xs font-semibold text-ink-body"
                  >
                    Mark {item.present ? "missing" : "present"}
                  </button>
                </li>
              ))}
            </ul>

            <div className="mt-6 rounded-lg border border-line bg-surface p-5">
              <h2 className="text-sm font-bold text-ink">Paperless pack preflight</h2>
              <p className="mt-1 text-xs text-ink-subtle">
                Evidence only. This does not validate a certificate and does not guarantee acceptance.
              </p>
              <ul className="mt-3 space-y-2 text-sm">
                {[
                  {
                    label: "At least one document",
                    ok: activeDocuments.length > 0,
                    detail: `${activeDocuments.length} current file(s)`,
                  },
                  {
                    label: "Every document type confirmed",
                    ok: activeDocuments.every((document) => document.doc_type_confirmed),
                    detail: `${activeDocuments.filter((document) => document.doc_type_confirmed).length} of ${activeDocuments.length} confirmed`,
                  },
                  {
                    label: "Every file has readable pages",
                    ok: activeDocuments.every((document) => (document.page_count ?? 0) > 0),
                    detail: `${activeDocuments.filter((document) => (document.page_count ?? 0) > 0).length} of ${activeDocuments.length} with pages`,
                  },
                  {
                    label: "No reading error",
                    ok: activeDocuments.every((document) => document.processing_status !== "failed"),
                    detail: `${activeDocuments.filter((document) => document.processing_status === "failed").length} failed`,
                  },
                  {
                    label: "Required types covered",
                    ok: checklist.filter((item) => item.required).every((item) => item.present),
                    detail: checklist
                      .filter((item) => item.required && !item.present)
                      .map((item) => item.doc_type.replaceAll("_", " "))
                      .join(", ") || "all present",
                  },
                ].map((row) => (
                  <li key={row.label} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-ink">
                      {row.ok ? (
                        <CheckCircle size={18} className="text-success" />
                      ) : (
                        <WarningCircle size={18} className="text-warning" />
                      )}
                      {row.label}
                    </span>
                    <span className="text-xs text-ink-subtle">{row.detail}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-ink-subtle">
                Legibility, page orientation, file naming, document order and signature fields are not checked by the
                app. A person must look at the file.
              </p>
            </div>
          </section>
        )}

        {tab === "report" && (
          <section className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-lg border border-line bg-surface p-5">
              <h1 className="text-xl font-bold text-ink">Internal document-readiness check</h1>
              <p className="mt-1 text-sm text-ink-body">
                Not customs approval or legal advice. Verify requirements with your broker.
              </p>
              <ul className="mt-4 space-y-2">
                {evaluation.gates.map((gate) => (
                  <li key={gate.id} className="flex items-start gap-2 rounded-md border border-line px-3 py-2">
                    {gate.status === "pass" ? (
                      <CheckCircle size={18} className="mt-0.5 text-success" />
                    ) : (
                      <XCircle size={18} className="mt-0.5 text-critical" />
                    )}
                    <div>
                      <p className="text-sm font-semibold text-ink">{gate.id.replaceAll("_", " ")}</p>
                      <p className="text-xs text-ink-subtle">{gate.reason}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-4">
              <div className="rounded-lg border border-line bg-surface p-5">
                <h2 className="text-base font-bold text-ink">Approval</h2>
                {shipment.approved_at ? (
                  <p className="mt-1 text-sm text-success">
                    Approved {new Date(shipment.approved_at).toLocaleString()} by a named approver.
                  </p>
                ) : (
                  <>
                    <p className="mt-1 text-xs text-ink-subtle">
                      {evaluation.passed
                        ? "Every gate passes. A named approver must decide."
                        : "A gate fails. Fix it, or override a Critical issue with a written reason."}
                    </p>
                    <button
                      onClick={() => void approveShipment()}
                      disabled={!evaluation.passed || role !== "owner" || busy === "approve"}
                      className="mt-3 h-10 rounded-md bg-primary px-4 text-sm font-semibold text-surface disabled:opacity-50"
                    >
                      {busy === "approve" ? "Approving…" : "Approve shipment"}
                    </button>
                    {role !== "owner" && (
                      <p className="mt-2 text-xs text-ink-subtle">Only an exporter manager can approve.</p>
                    )}
                  </>
                )}
                {data.approvals.length > 0 && (
                  <ul className="mt-3 space-y-1 text-xs text-ink-subtle">
                    {data.approvals.map((approval) => (
                      <li key={approval.id}>
                        {approval.decision} · {new Date(approval.created_at).toLocaleString()}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-lg border border-line bg-surface p-5">
                <h2 className="text-base font-bold text-ink">Report package</h2>
                <p className="mt-1 text-xs text-ink-subtle">
                  Blocked while a gate fails. The reasons are listed on the left.
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    onClick={() => void downloadReport("pdf")}
                    disabled={!evaluation.passed || busy === "report-pdf"}
                    className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-surface disabled:opacity-50"
                  >
                    <DownloadSimple size={16} /> Download PDF
                  </button>
                  <button
                    onClick={() => void downloadReport("csv")}
                    disabled={!evaluation.passed || busy === "report-csv"}
                    className="inline-flex h-10 items-center gap-2 rounded-md border border-line px-4 text-sm font-semibold text-ink-body disabled:opacity-50"
                  >
                    <DownloadSimple size={16} /> Download CSV
                  </button>
                </div>
              </div>

              <div className="rounded-lg border border-line bg-surface p-5">
                <h2 className="text-base font-bold text-ink">CHA hand-off pack</h2>
                <p className="mt-1 text-xs text-ink-subtle">
                  A signed, time-limited link to the current document versions and the report.
                </p>
                <button
                  onClick={() => void createHandoff()}
                  disabled={!evaluation.passed || busy === "handoff"}
                  className="mt-3 inline-flex h-10 items-center gap-2 rounded-md border border-line px-4 text-sm font-semibold text-ink-body disabled:opacity-50"
                >
                  <LinkSimple size={16} /> Create hand-off link
                </button>
                <ul className="mt-3 space-y-1 text-xs text-ink-subtle">
                  {data.handoffLinks.map((link) => (
                    <li key={link.id}>
                      /handoff/{link.token.slice(0, 8)}… · expires {new Date(link.expires_at).toLocaleString()}
                    </li>
                  ))}
                </ul>
              </div>

              {role === "owner" && (
                <div className="rounded-lg border border-critical bg-critical-bg p-5">
                  <h2 className="text-base font-bold text-critical">Delete the data in this shipment</h2>
                  <p className="mt-1 text-xs text-critical">
                    Removes the files, claims and derived outputs. The deletion event stays in the audit trail.
                  </p>
                  <button
                    onClick={() => void deleteData()}
                    disabled={busy === "delete"}
                    className="mt-3 inline-flex h-10 items-center gap-2 rounded-md border border-critical px-4 text-sm font-semibold text-critical disabled:opacity-60"
                  >
                    <Trash size={16} /> Delete data
                  </button>
                </div>
              )}
            </div>
          </section>
        )}

        {tab === "audit" && (
          <section>
            <h1 className="text-xl font-bold text-ink">Audit trail</h1>
            {data.auditEvents.length === 0 ? (
              <p className="mt-4 rounded-lg border border-line bg-surface px-5 py-8 text-sm text-ink-body">
                No audit events yet.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-line rounded-lg border border-line bg-surface">
                {data.auditEvents.map((event) => (
                  <li key={event.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                    <span className="font-mono text-xs text-ink-body">{event.action}</span>
                    <span className="text-xs text-ink-subtle">
                      {event.entity} · {new Date(event.created_at).toLocaleString()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </main>

      <footer className="fixed inset-x-0 bottom-0 border-t border-line bg-surface px-5 py-3 text-center text-xs text-ink-subtle">
        Internal document-readiness check. Not customs approval.
      </footer>
    </div>
  );
}

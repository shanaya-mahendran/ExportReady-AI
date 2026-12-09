"use client";

import { useEffect, useState } from "react";
import { DownloadSimple, WarningCircle } from "@phosphor-icons/react";

interface HandoffPayload {
  shipment: { shipment_reference: string | null; status: string; approved_at: string | null };
  documents: Array<{
    index: number;
    doc_type: string;
    version: number;
    page_count: number | null;
    url: string | null;
  }>;
  changedAfterApproval: boolean;
  expiresAt: string;
  label: string;
  disclaimer: string;
}

export default function HandoffView({ token }: { token: string }) {
  const [data, setData] = useState<HandoffPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/handoff/${token}`)
      .then(async (response) => {
        const payload = await response.json();
        if (!active) return;
        if (!response.ok) {
          setError(payload.error ?? "This link cannot be opened.");
          return;
        }
        setData(payload);
      })
      .catch(() => {
        if (active) setError("This link cannot be opened.");
      });
    return () => {
      active = false;
    };
  }, [token]);

  return (
    <main className="mx-auto max-w-3xl px-5 py-10">
      <p className="text-xs font-semibold text-primary">CHA hand-off pack</p>
      <h1 className="mt-1 text-2xl font-bold text-ink">Internal document-readiness check</h1>

      {error && (
        <p role="alert" className="mt-6 rounded-md border border-critical bg-critical-bg px-4 py-3 text-sm text-critical">
          {error}
        </p>
      )}

      {!data && !error && <p role="status" className="mt-6 text-sm text-ink-subtle">Loading the pack…</p>}

      {data && (
        <>
          <p className="mt-2 text-sm text-ink-body">
            Shipment {data.shipment.shipment_reference ?? "—"} · status {data.shipment.status.replaceAll("_", " ")}
            {data.shipment.approved_at ? ` · approved ${new Date(data.shipment.approved_at).toLocaleDateString()}` : ""}
          </p>

          {data.changedAfterApproval && (
            <p className="mt-4 flex items-start gap-2 rounded-md border border-warning bg-warning-bg px-4 py-3 text-sm text-warning">
              <WarningCircle size={18} className="mt-0.5" />
              A document changed after this pack was approved. Ask the exporter to approve the new version.
            </p>
          )}

          <ol className="mt-6 divide-y divide-line rounded-lg border border-line bg-surface">
            {data.documents.map((document) => (
              <li key={document.index} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div>
                  <p className="font-semibold text-ink">
                    {document.index}. {document.doc_type.replaceAll("_", " ")} · v{document.version}
                  </p>
                  <p className="text-xs text-ink-subtle">
                    {document.page_count ? `${document.page_count} page(s)` : "page count unknown"}
                  </p>
                </div>
                {document.url ? (
                  <a
                    href={document.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 items-center gap-2 rounded-md border border-line px-3 text-sm font-semibold text-ink-body"
                  >
                    <DownloadSimple size={16} /> Open file
                  </a>
                ) : (
                  <span className="text-xs text-ink-subtle">Link unavailable</span>
                )}
              </li>
            ))}
          </ol>

          <p className="mt-6 text-xs text-ink-subtle">
            {data.disclaimer} This link expires {new Date(data.expiresAt).toLocaleString()}.
          </p>
        </>
      )}
    </main>
  );
}

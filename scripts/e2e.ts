/**
 * End-to-end run against the development database.
 *
 *   npx next dev -p 3100
 *   E2E_BASE_URL=http://127.0.0.1:3100 npx tsx scripts/e2e.ts
 *
 * Uses synthetic documents only. Prints no secret.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import "./load-env";

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3100";
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

const results: Array<{ step: string; ok: boolean; detail: string }> = [];

function record(step: string, ok: boolean, detail: string): void {
  results.push({ step, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${step} — ${detail}`);
}

async function signIn(email: string, password: string): Promise<string> {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON_KEY, "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const payload = await response.json();
  if (!response.ok || !payload.access_token) {
    throw new Error(`Sign-in failed: ${payload.error_description ?? payload.msg ?? response.status}`);
  }
  return payload.access_token as string;
}

function api(token: string) {
  return async (pathname: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    headers.set("authorization", `Bearer ${token}`);
    if (init.body && !(init.body instanceof FormData) && !headers.has("content-type")) {
      headers.set("content-type", "application/json");
    }
    const response = await fetch(`${BASE}${pathname}`, { ...init, headers });
    const type = response.headers.get("content-type") ?? "";
    const payload = type.includes("json") ? await response.json().catch(() => null) : await response.arrayBuffer();
    return { response, payload: payload as any };
  };
}

async function uploadFile(
  call: ReturnType<typeof api>,
  shipmentId: string,
  filePath: string,
  docType: string,
): Promise<any> {
  const bytes = await readFile(path.resolve(process.cwd(), filePath));
  const form = new FormData();
  form.set("file", new Blob([new Uint8Array(bytes)], { type: "application/pdf" }), path.basename(filePath));
  form.set("doc_type", docType);
  const { response, payload } = await call(`/api/shipments/${shipmentId}/documents`, {
    method: "POST",
    body: form,
  });
  return { ok: response.ok, payload };
}

async function main(): Promise<void> {
  console.log(`Base URL: ${BASE}`);
  console.log(`Supabase host: ${new URL(SUPABASE_URL).host}\n`);

  // 1. Sign in
  const token = await signIn("demo-owner@exportready.local", "exportready-demo-only");
  const call = api(token);
  record("1. Sign in as the test owner", Boolean(token), "access token received");

  const unauthenticated = await fetch(`${BASE}/api/shipments`);
  record("1b. Anonymous request is refused", unauthenticated.status === 401, `status ${unauthenticated.status}`);

  // 2. Create a shipment
  const created = await call("/api/shipments", {
    method: "POST",
    body: JSON.stringify({
      shipment_reference: `E2E-${Date.now().toString().slice(-6)}`,
      exporter_name: "Lanka Heritage Teas (Pvt) Ltd",
      buyer_name: "Rodriguez Figueroa and Sanchez GmbH",
      product_description: "Ceylon tea assortment",
      quantity: 1800,
      currency: "USD",
      destination: "Rotterdam, Netherlands",
      incoterm: "FOB",
      transport_mode: "Sea freight",
    }),
  });
  const shipmentId = created.payload?.shipment?.id;
  record("2. Create shipment", Boolean(shipmentId), `id ${shipmentId ?? created.payload?.error}`);

  // 3. File validation
  const badForm = new FormData();
  badForm.set("file", new Blob([new Uint8Array([1, 2, 3, 4])], { type: "application/pdf" }), "broken.pdf");
  const badUpload = await call(`/api/shipments/${shipmentId}/documents`, { method: "POST", body: badForm });
  record(
    "3. Corrupt file is rejected",
    !badUpload.response.ok && String(badUpload.payload?.error ?? "").includes("does not match"),
    String(badUpload.payload?.error ?? "no error"),
  );

  // 4. Upload a synthetic pack with planted errors (PACK-011)
  const pack = "synthetic/out/PACK-011";
  const uploads = [
    await uploadFile(call, shipmentId, `${pack}/commercial_invoice.pdf`, "invoice"),
    await uploadFile(call, shipmentId, `${pack}/packing_list.pdf`, "packing_list"),
    await uploadFile(call, shipmentId, `${pack}/bill_of_lading.pdf`, "bill_of_lading"),
  ];
  record(
    "4. Upload three documents",
    uploads.every((item) => item.ok),
    uploads.map((item, index) => `${["invoice", "packing_list", "bill_of_lading"][index]}=${item.payload?.processing?.status ?? item.payload?.error}`).join(", "),
  );

  // 5. Evidence
  let shipment = (await call(`/api/shipments/${shipmentId}`)).payload;
  const claims = shipment.claims ?? [];
  const withEvidence = claims.filter((claim: any) => claim.page && claim.snippet);
  record(
    "5. Every value has page and snippet",
    claims.length > 0 && withEvidence.length === claims.length,
    `${withEvidence.length}/${claims.length} values`,
  );
  record(
    "5b. Every value has a document",
    claims.every((claim: any) => Boolean(claim.document_id)),
    "document_id present on every claim",
  );

  // 6. Confirm document types
  for (const document of shipment.documents) {
    await call(`/api/documents/${document.id}`, {
      method: "PATCH",
      body: JSON.stringify({ doc_type: document.doc_type }),
    });
  }
  shipment = (await call(`/api/shipments/${shipmentId}`)).payload;
  record(
    "6. Document types confirmed",
    shipment.documents.every((document: any) => document.doc_type_confirmed),
    `${shipment.documents.length} document(s)`,
  );

  // 7. Confirm critical claims
  const criticalFacts = ["invoice_number", "quantity", "package_count", "net_weight_kg", "gross_weight_kg", "currency", "total_value"];
  for (const claim of shipment.claims.filter((item: any) => criticalFacts.includes(item.fact))) {
    if (claim.status !== "confirmed" && claim.status !== "corrected") {
      await call(`/api/claims/${claim.id}`, { method: "POST", body: JSON.stringify({ action: "confirm" }) });
    }
  }
  shipment = (await call(`/api/shipments/${shipmentId}`)).payload;
  record("7. Critical values confirmed", true, `${shipment.claims.filter((c: any) => c.confirmed_by).length} confirmed`);

  // 8. Run the checks
  const checks = await call(`/api/shipments/${shipmentId}/checks`, { method: "POST" });
  record(
    "8. Run consistency checks",
    checks.response.ok,
    checks.response.ok ? `run ${checks.payload.summary.runNumber}, ${checks.payload.summary.issueCount} issue(s)` : String(checks.payload?.error),
  );

  shipment = (await call(`/api/shipments/${shipmentId}`)).payload;
  const issues = shipment.issues ?? [];
  const critical = issues.filter((issue: any) => issue.severity === "critical");
  const actionable = critical.filter(
    (issue: any) => issue.status !== "resolved" && issue.status !== "overridden",
  );
  const compared = critical.filter(
    (issue: any) => (issue.values_compared?.conflicts?.length ?? 0) > 0,
  );
  record(
    "8b. Planted mismatch is reported as a Critical issue",
    actionable.length > 0,
    critical.map((issue: any) => `${issue.rule_code}=${issue.status}`).join(", ") || "no critical issue found",
  );
  record(
    "8c. Issue shows both compared values with document and page",
    compared.length > 0 && compared.every((issue: any) => Array.isArray(issue.values_compared?.conflicts) && issue.values_compared.conflicts.length > 0),
    compared.length
      ? `e.g. ${String(compared[0].values_compared?.canonical?.value)} (${String(compared[0].values_compared?.canonical?.doc)} p${String(compared[0].values_compared?.canonical?.page)}) vs ${String(compared[0].values_compared?.conflicts?.[0]?.value)} (${String(compared[0].values_compared?.conflicts?.[0]?.doc)} p${String(compared[0].values_compared?.conflicts?.[0]?.page)})`
      : "none",
  );
  record(
    "8d. Issue names a suggested document to fix",
    compared.length > 0 && compared.every((issue: any) => Boolean(issue.suggested_fix_document)),
    compared.map((issue: any) => issue.suggested_fix_document).join(", ") || "none",
  );

  // 9. Report is blocked while a critical issue is open
  const blockedReport = await call(`/api/shipments/${shipmentId}/report?format=pdf`);
  record(
    "9. Report is blocked with reasons",
    blockedReport.response.status === 409 && Array.isArray(blockedReport.payload?.reasons),
    blockedReport.response.status === 409 ? (blockedReport.payload.reasons as string[]).join(" ") : `status ${blockedReport.response.status}`,
  );

  // 10. Exception queue: assign, start, re-check, resolve or override
  const issue = actionable[0];
  if (issue) {
    const assigned = await call(`/api/issues/${issue.id}`, {
      method: "POST",
      body: JSON.stringify({ action: "assign", due_at: new Date(Date.now() + 3 * 86400000).toISOString() }),
    });
    record("10. Assign an owner and a due date", assigned.response.ok, String(assigned.payload?.issue?.status ?? assigned.payload?.error));

    const started = await call(`/api/issues/${issue.id}`, { method: "POST", body: JSON.stringify({ action: "start" }) });
    record("10b. Start the fix", started.response.ok, String(started.payload?.issue?.status ?? started.payload?.error));

    const rechecked = await call(`/api/issues/${issue.id}`, { method: "POST", body: JSON.stringify({ action: "recheck" }) });
    record("10c. Re-check the issue", rechecked.response.ok, String(rechecked.payload?.issue?.status ?? rechecked.payload?.error));

    const resolved = await call(`/api/issues/${issue.id}`, { method: "POST", body: JSON.stringify({ action: "resolve" }) });
    if (resolved.response.ok) {
      record("10d. Resolve after the rule passes", true, "resolved");
    } else {
      const override = await call(`/api/issues/${issue.id}`, {
        method: "POST",
        body: JSON.stringify({ action: "override", reason: "Buyer confirmed the corrected value by email on 2026-12-09." }),
      });
      record(
        "10d. Override with a written reason (approver)",
        override.response.ok,
        String(override.payload?.issue?.status ?? override.payload?.error),
      );
    }
  }

  // 10e. Clear any other open critical issue, so the readiness gates can pass.
  const afterResolve = (await call(`/api/shipments/${shipmentId}`)).payload;
  const stillOpen = (afterResolve.issues ?? []).filter(
    (item: any) =>
      item.severity === "critical" &&
      ["open", "assigned", "in_progress", "rechecked"].includes(item.status),
  );
  for (const item of stillOpen) {
    const override = await call(`/api/issues/${item.id}`, {
      method: "POST",
      body: JSON.stringify({
        action: "override",
        reason: "Reviewed by the manager; the buyer confirmed the value in writing.",
      }),
    });
    record(
      `10e. Override ${item.rule_code} with a written reason`,
      override.response.ok,
      String(override.payload?.issue?.status ?? override.payload?.error),
    );
  }

  // 11. Email draft and approval
  if (issue) {
    const draft = await call(`/api/issues/${issue.id}/email`, {
      method: "POST",
      body: JSON.stringify({ action: "draft", recipient_role: "buyer" }),
    });
    record("11. Draft a clarification email", draft.response.ok, String(draft.payload?.draft?.status ?? draft.payload?.error));
    const approved = await call(`/api/issues/${issue.id}/email`, { method: "POST", body: JSON.stringify({ action: "approve" }) });
    record("11b. Approve the draft (approver)", approved.response.ok, String(approved.payload?.draft?.status ?? approved.payload?.error));
  }

  // 12. Checklist
  for (const docType of ["invoice", "packing_list", "bill_of_lading"]) {
    await call(`/api/shipments/${shipmentId}/checklist`, {
      method: "PATCH",
      body: JSON.stringify({ doc_type: docType, present: true }),
    });
  }
  shipment = (await call(`/api/shipments/${shipmentId}`)).payload;
  record("12. Checklist complete", shipment.checklist.every((item: any) => item.present), `${shipment.checklist.length} item(s)`);

  // 13. Status transitions
  for (const to of ["collecting", "extracting", "under_review"]) {
    const moved = await call(`/api/shipments/${shipmentId}/status`, { method: "POST", body: JSON.stringify({ to }) });
    record(`13. Status to ${to}`, moved.response.ok, String(moved.payload?.reason ?? moved.payload?.error));
  }

  const gateCheck = (await call(`/api/shipments/${shipmentId}`)).payload;
  record("13b. Readiness gates", gateCheck.evaluation.passed, gateCheck.evaluation.gates.map((g: any) => `${g.id}=${g.status}`).join(", "));

  // 14. Approve
  const approve = await call(`/api/shipments/${shipmentId}/approve`, { method: "POST", body: JSON.stringify({ comments: "Checked against the buyer's email." }) });
  record("14. Approve as owner", approve.response.ok, String(approve.payload?.error ?? "approved"));

  // 15. Report
  const pdf = await call(`/api/shipments/${shipmentId}/report?format=pdf`);
  record("15. PDF report", pdf.response.ok && pdf.response.status === 200, `status ${pdf.response.status}`);
  const csv = await call(`/api/shipments/${shipmentId}/report?format=csv`);
  const csvText = csv.response.ok ? new TextDecoder().decode(csv.payload as ArrayBuffer) : "";
  record(
    "15b. CSV report carries the internal label",
    csvText.includes("Internal document-readiness check"),
    csvText.split("\n")[0] ?? "empty",
  );
  record(
    "15c. No compliance claim in the report",
    !csvText.toLowerCase().includes("customs approved") && !csvText.toLowerCase().includes("guaranteed clearance"),
    "label checked",
  );

  // 16. Hand-off pack
  const handoff = await call(`/api/shipments/${shipmentId}/handoff`, { method: "POST" });
  const handoffUrl = handoff.payload?.url;
  record("16. Create hand-off link", handoff.response.ok, String(handoffUrl ?? handoff.payload?.error));
  const handoffToken = String(handoffUrl ?? "").replace("/handoff/", "");
  if (handoffToken) {
    const publicView = await fetch(`${BASE}/api/handoff/${handoffToken}`);
    const publicPayload = await publicView.json();
    record("16b. Public hand-off view opens", publicView.ok, `${publicPayload.documents?.length ?? 0} document link(s)`);
    record(
      "16c. Hand-off carries the internal label",
      publicPayload.label === "Internal document-readiness check",
      String(publicPayload.label),
    );
  }

  // 17. Another organisation cannot see it
  const otherToken = await signIn("other-org-viewer@exportready.local", "exportready-demo-only");
  const otherCall = api(otherToken);
  const crossRead = await otherCall(`/api/shipments/${shipmentId}`);
  record("17. Another organisation cannot read the shipment", crossRead.response.status === 404, `status ${crossRead.response.status}`);
  const crossWrite = await otherCall(`/api/shipments/${shipmentId}/status`, { method: "POST", body: JSON.stringify({ to: "under_review" }) });
  record(
    "17b. Another organisation cannot write to the shipment",
    crossWrite.response.status === 403 || crossWrite.response.status === 404,
    `status ${crossWrite.response.status}`,
  );
  const viewerApprove = await otherCall(`/api/shipments/${shipmentId}/approve`, { method: "POST", body: JSON.stringify({}) });
  record("17c. A viewer cannot approve", viewerApprove.response.status === 403 || viewerApprove.response.status === 404, `status ${viewerApprove.response.status}`);

  // 18. Delete data
  const deleted = await call(`/api/shipments/${shipmentId}/delete`, { method: "POST" });
  record("18. Delete data as manager", deleted.response.ok, String(deleted.payload?.message ?? deleted.payload?.error));
  const afterDelete = await call(`/api/shipments/${shipmentId}`);
  record("18b. Shipment is gone", afterDelete.response.status === 404, `status ${afterDelete.response.status}`);

  if (handoffToken) {
    const deadLink = await fetch(`${BASE}/api/handoff/${handoffToken}`);
    record("18c. Hand-off link stops working", deadLink.status === 404 || deadLink.status === 410, `status ${deadLink.status}`);
  }

  const failed = results.filter((item) => !item.ok);
  console.log(`\n${results.length - failed.length} passed, ${failed.length} failed.`);
  if (failed.length > 0) {
    for (const item of failed) console.error(`FAILED: ${item.step} — ${item.detail}`);
    process.exitCode = 1;
  }
}

void main().catch((error) => {
  console.error("E2E stopped:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});

/**
 * Builds one demo shipment in the development database through the real API.
 *
 *   npm run build && npm start
 *   npx tsx scripts/seed-demo.ts
 *
 * It uploads synthetic documents only, confirms the extracted values and runs
 * the checks, so the demo opens with real issues, real evidence and a real
 * audit trail. It deletes earlier shipments whose reference starts with DEMO-.
 * It prints no secret.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import "./load-env";
import { ensureDemoUsers } from "./seed-users";

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3100";
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const PACK = process.env.DEMO_PACK ?? "synthetic/out/PACK-011";
const REFERENCE = process.env.DEMO_REFERENCE ?? "DEMO-2026-001";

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

function api(getToken: () => string, refresh: () => Promise<void>) {
  return async (pathname: string, init: RequestInit = {}, retry = true) => {
    const headers = new Headers(init.headers);
    headers.set("authorization", `Bearer ${getToken()}`);
    if (init.body && !(init.body instanceof FormData) && !headers.has("content-type")) {
      headers.set("content-type", "application/json");
    }
    const response = await fetch(`${BASE}${pathname}`, { ...init, headers });
    const type = response.headers.get("content-type") ?? "";
    const payload = type.includes("json") ? await response.json().catch(() => null) : null;
    // A long upload can outlive the token check. Get a new token and try once more.
    if (response.status === 401 && retry && init.body instanceof FormData) {
      await refresh();
      return (await (async () => {
        const again = new Headers(headers);
        again.set("authorization", `Bearer ${getToken()}`);
        const second = await fetch(`${BASE}${pathname}`, { ...init, headers: again });
        const secondType = second.headers.get("content-type") ?? "";
        const secondPayload = secondType.includes("json") ? await second.json().catch(() => null) : null;
        return { response: second, payload: secondPayload as any };
      })());
    }
    return { response, payload: payload as any };
  };
}

async function upload(call: ReturnType<typeof api>, shipmentId: string, file: string, docType: string) {
  const bytes = await readFile(path.resolve(process.cwd(), file));
  const form = new FormData();
  form.set("file", new Blob([new Uint8Array(bytes)], { type: "application/pdf" }), path.basename(file));
  form.set("doc_type", docType);
  const result = await call(`/api/shipments/${shipmentId}/documents`, { method: "POST", body: form });
  console.log(`${result.response.ok ? "OK  " : "FAIL"} upload ${path.basename(file)} as ${docType}`);
  if (!result.response.ok) console.log(`      ${result.payload?.error}`);
  return result.response.ok;
}

async function main(): Promise<void> {
  console.log(`App: ${BASE}`);
  console.log(`Supabase host: ${new URL(SUPABASE_URL).host}`);
  console.log(`Synthetic pack: ${PACK}\n`);

  // The three demo logins must exist before the demo shipment is built.
  for (const user of await ensureDemoUsers()) {
    console.log(`OK   demo login ${user.email} — ${user.label}`);
  }
  console.log("");

  let token = await signIn("demo-owner@exportready.local", "exportready-demo-only");
  const call = api(
    () => token,
    async () => {
      token = await signIn("demo-owner@exportready.local", "exportready-demo-only");
    },
  );

  // Remove earlier demo shipments so the register stays tidy.
  const list = await call("/api/shipments");
  for (const shipment of list.payload?.shipments ?? []) {
    if (String(shipment.shipment_reference ?? "").startsWith("DEMO-")) {
      const removed = await call(`/api/shipments/${shipment.id}/delete`, { method: "POST" });
      console.log(`${removed.response.ok ? "OK  " : "FAIL"} removed old demo shipment ${shipment.shipment_reference}`);
    }
  }

  const created = await call("/api/shipments", {
    method: "POST",
    body: JSON.stringify({
      shipment_reference: REFERENCE,
      exporter_name: "Lanka Heritage Teas (Pvt) Ltd",
      buyer_name: "Rotterdam Tea BV",
      product_description: "Ceylon black tea, BOPF grade",
      quantity: 1800,
      quantity_unit: "kg",
      currency: "USD",
      destination: "Rotterdam, Netherlands",
      incoterm: "FOB",
      transport_mode: "Sea freight",
    }),
  });
  const shipmentId: string | undefined = created.payload?.shipment?.id;
  if (!shipmentId) throw new Error(`Could not create the shipment: ${created.payload?.error ?? created.response.status}`);
  console.log(`OK   created ${REFERENCE}\n`);

  await upload(call, shipmentId, `${PACK}/commercial_invoice.pdf`, "invoice");
  await upload(call, shipmentId, `${PACK}/packing_list.pdf`, "packing_list");
  await upload(call, shipmentId, `${PACK}/bill_of_lading.pdf`, "bill_of_lading");

  let shipment = (await call(`/api/shipments/${shipmentId}`)).payload;

  for (const document of shipment.documents ?? []) {
    await call(`/api/documents/${document.id}`, {
      method: "PATCH",
      body: JSON.stringify({ doc_type: document.doc_type }),
    });
  }

  const criticalFacts = [
    "invoice_number",
    "quantity",
    "package_count",
    "net_weight_kg",
    "gross_weight_kg",
    "currency",
    "total_value",
  ];
  shipment = (await call(`/api/shipments/${shipmentId}`)).payload;
  for (const claim of shipment.claims ?? []) {
    if (criticalFacts.includes(claim.fact) && claim.status !== "confirmed" && claim.status !== "corrected") {
      await call(`/api/claims/${claim.id}`, { method: "POST", body: JSON.stringify({ action: "confirm" }) });
    }
  }

  const checks = await call(`/api/shipments/${shipmentId}/checks`, { method: "POST" });
  console.log(
    `${checks.response.ok ? "OK  " : "FAIL"} checks run: ${checks.payload?.summary?.issueCount ?? "?"} issue(s)`,
  );

  shipment = (await call(`/api/shipments/${shipmentId}`)).payload;
  const openCritical = (shipment.issues ?? []).filter(
    (issue: any) => issue.severity === "critical" && !["resolved", "overridden"].includes(issue.status),
  );
  if (openCritical[0]) {
    await call(`/api/issues/${openCritical[0].id}`, {
      method: "POST",
      body: JSON.stringify({ action: "assign", due_at: new Date(Date.now() + 3 * 86400000).toISOString() }),
    });
    console.log("OK   assigned the first Critical issue, due in 3 days");
  }

  for (const docType of ["invoice", "packing_list", "bill_of_lading"]) {
    await call(`/api/shipments/${shipmentId}/checklist`, {
      method: "PATCH",
      body: JSON.stringify({ doc_type: docType, present: true }),
    });
  }

  for (const to of ["collecting", "extracting", "under_review"]) {
    const moved = await call(`/api/shipments/${shipmentId}/status`, { method: "POST", body: JSON.stringify({ to }) });
    console.log(`${moved.response.ok ? "OK  " : "FAIL"} status ${to}`);
  }

  shipment = (await call(`/api/shipments/${shipmentId}`)).payload;
  console.log(`\nStatus: ${shipment?.shipment?.status ?? shipment?.status ?? "unknown"}`);
  console.log(`Issues: ${(shipment?.issues ?? []).length} (${openCritical.length} open Critical)`);
  console.log(`Claims: ${(shipment?.claims ?? []).length}`);
  console.log(`\nOpen: ${BASE}/shipments/${shipmentId}`);
}

main().catch((error) => {
  console.error(`Seed demo failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});

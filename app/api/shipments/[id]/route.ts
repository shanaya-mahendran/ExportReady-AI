import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerContext } from "../../../../src/lib/db/server";
import { errorResponse, requirePermission, writeAudit } from "../../../../src/lib/api/handler";
import { evaluateGates } from "../../../../src/lib/rules/gates";
import { SHIPMENT_STATUSES, STATUS_LABELS, type ShipmentStatus } from "../../../../src/lib/workflow/state";

const patchSchema = z.object({
  cusdec_registered_at: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date in the form YYYY-MM-DD")
    .nullable(),
});

/** Records the CusDec registration date, which starts the 30-day export window. */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = z.object({ id: z.string().uuid() }).parse(await params);
    const context = await getServerContext(request);
    requirePermission(context, "shipment.update");
    const body = patchSchema.parse(await request.json());

    const { data, error } = await context.supabase
      .from("shipments")
      .update({ cusdec_registered_at: body.cusdec_registered_at })
      .eq("id", id)
      .eq("organisation_id", context.organisationId)
      .select("id,cusdec_registered_at")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return NextResponse.json({ error: "Shipment not found" }, { status: 404 });

    await writeAudit(context, {
      action: "shipment.cusdec_date",
      entity: "shipments",
      entityId: id,
      after: { cusdec_registered_at: body.cusdec_registered_at },
    });

    return NextResponse.json({ shipment: data });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = z.object({ id: z.string().uuid() }).parse(await params);
    const context = await getServerContext(request);

    const { data: shipment, error: shipmentError } = await context.supabase
      .from("shipments")
      .select("*")
      .eq("id", id)
      .eq("organisation_id", context.organisationId)
      .maybeSingle();
    if (shipmentError) throw new Error(shipmentError.message);
    if (!shipment) return NextResponse.json({ error: "Shipment not found" }, { status: 404 });

    const [documents, claims, checks, issues, parties, checklist, approvals, runs, drafts, links, audit] =
      await Promise.all([
        context.supabase.from("documents").select("*").eq("shipment_id", id).eq("organisation_id", context.organisationId).order("created_at", { ascending: false }),
        context.supabase.from("claims").select("*").eq("shipment_id", id).eq("organisation_id", context.organisationId).order("fact"),
        context.supabase.from("checks").select("*").eq("shipment_id", id).eq("organisation_id", context.organisationId),
        context.supabase.from("issues").select("*").eq("shipment_id", id).eq("organisation_id", context.organisationId).order("created_at"),
        context.supabase.from("shipment_parties").select("*").eq("shipment_id", id).eq("organisation_id", context.organisationId),
        context.supabase.from("checklist_items").select("*").eq("shipment_id", id).eq("organisation_id", context.organisationId).order("doc_type"),
        context.supabase.from("approvals").select("*").eq("shipment_id", id).eq("organisation_id", context.organisationId).order("created_at", { ascending: false }),
        context.supabase.from("check_runs").select("*").eq("shipment_id", id).eq("organisation_id", context.organisationId).order("run_number", { ascending: false }).limit(20),
        context.supabase.from("email_drafts").select("*").eq("shipment_id", id).eq("organisation_id", context.organisationId).order("created_at", { ascending: false }),
        context.supabase.from("handoff_links").select("*").eq("shipment_id", id).eq("organisation_id", context.organisationId).order("created_at", { ascending: false }),
        context.supabase.from("audit_events").select("*").eq("organisation_id", context.organisationId).eq("entity_id", id).order("created_at", { ascending: false }).limit(100),
      ]);

    for (const response of [documents, claims, checks, issues, parties, checklist, approvals, runs, drafts, links, audit]) {
      if (response.error) throw new Error(response.error.message);
    }

    const evaluation = evaluateGates({
      documents: documents.data ?? [],
      claims: claims.data ?? [],
      issues: issues.data ?? [],
      requiredDocuments: (checklist.data ?? []).filter((item) => item.required).map((item) => item.doc_type),
    });

    return NextResponse.json({
      shipment,
      statusLabel: STATUS_LABELS[shipment.status as ShipmentStatus] ?? shipment.status,
      statuses: SHIPMENT_STATUSES,
      role: context.role,
      documents: documents.data ?? [],
      claims: claims.data ?? [],
      checks: checks.data ?? [],
      issues: issues.data ?? [],
      parties: parties.data ?? [],
      checklist: checklist.data ?? [],
      approvals: approvals.data ?? [],
      checkRuns: runs.data ?? [],
      emailDrafts: drafts.data ?? [],
      handoffLinks: links.data ?? [],
      auditEvents: audit.data ?? [],
      evaluation,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

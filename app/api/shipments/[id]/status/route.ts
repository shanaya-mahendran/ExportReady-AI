import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerContext } from "../../../../../src/lib/db/server";
import { errorResponse, requirePermission, writeAudit } from "../../../../../src/lib/api/handler";
import {
  evaluateTransition,
  SHIPMENT_STATUSES,
  type ShipmentStatus,
} from "../../../../../src/lib/workflow/state";

const bodySchema = z.object({ to: z.enum(SHIPMENT_STATUSES) });

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = z.object({ id: z.string().uuid() }).parse(await params);
    const body = bodySchema.parse(await request.json());
    const context = await getServerContext(request);
    requirePermission(context, "shipment.update");

    const { data: shipment, error } = await context.supabase
      .from("shipments")
      .select("*")
      .eq("id", id)
      .eq("organisation_id", context.organisationId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!shipment) return NextResponse.json({ error: "Shipment not found" }, { status: 404 });

    const [documents, claims, issues, checklist, approvals, links] = await Promise.all([
      context.supabase.from("documents").select("id,doc_type,superseded,processing_status,doc_type_confirmed").eq("shipment_id", id).eq("organisation_id", context.organisationId),
      context.supabase.from("claims").select("id,document_id,fact,status,value").eq("shipment_id", id).eq("organisation_id", context.organisationId),
      context.supabase.from("issues").select("id,severity,status,waiver_reason").eq("shipment_id", id).eq("organisation_id", context.organisationId),
      context.supabase.from("checklist_items").select("doc_type,required,present").eq("shipment_id", id).eq("organisation_id", context.organisationId),
      context.supabase.from("approvals").select("id,approver,decision").eq("shipment_id", id).eq("organisation_id", context.organisationId),
      context.supabase.from("handoff_links").select("id,expires_at,revoked_at").eq("shipment_id", id).eq("organisation_id", context.organisationId),
    ]);

    for (const response of [documents, claims, issues, checklist, approvals, links]) {
      if (response.error) throw new Error(response.error.message);
    }

    const activeLink = (links.data ?? []).find(
      (link) => !link.revoked_at && new Date(link.expires_at).getTime() > Date.now(),
    );

    const check = evaluateTransition(shipment.status as ShipmentStatus, body.to, {
      documents: documents.data ?? [],
      claims: claims.data ?? [],
      issues: issues.data ?? [],
      checklist: checklist.data ?? [],
      approverId: (approvals.data ?? []).find((approval) => approval.decision === "approved")?.approver ?? null,
      handoffLinkId: activeLink?.id ?? null,
    });

    if (!check.allowed) {
      return NextResponse.json({ error: check.reason }, { status: 400 });
    }

    const update: Record<string, unknown> = { status: body.to };
    if (body.to === "approved") update.approved_at = new Date().toISOString();
    if (body.to === "handed_off") update.handed_off_at = new Date().toISOString();

    const { data: updated, error: updateError } = await context.supabase
      .from("shipments")
      .update(update)
      .eq("id", id)
      .eq("organisation_id", context.organisationId)
      .select("*")
      .single();
    if (updateError) throw new Error(updateError.message);

    await writeAudit(context, {
      action: "shipment.status_changed",
      entity: "shipments",
      entityId: id,
      before: { status: shipment.status },
      after: { status: updated.status, reason: check.reason },
    });

    return NextResponse.json({ shipment: updated, reason: check.reason });
  } catch (error) {
    return errorResponse(error);
  }
}

import { NextRequest, NextResponse } from "next/server";
import { getServerContext } from "../../../src/lib/db/server";
import { errorResponse } from "../../../src/lib/api/handler";

/**
 * One read for the workspace pages: shipments, parties, issues, checklist
 * items and recent audit events for the caller's organisation.
 *
 * Row-level security still applies, and the organisation filter is repeated in
 * the query so a service-role client cannot widen the result.
 */
export async function GET(request: NextRequest) {
  try {
    const context = await getServerContext(request);
    const organisation = context.organisationId;

    const [shipmentResult, partyResult, issueResult, checklistResult, auditResult] = await Promise.all([
      context.supabase
        .from("shipments")
        .select("id,shipment_reference,status,created_at,approved_at,profile")
        .eq("organisation_id", organisation)
        .order("created_at", { ascending: false }),
      context.supabase
        .from("shipment_parties")
        .select("shipment_id,party_type,legal_name")
        .eq("organisation_id", organisation),
      context.supabase
        .from("issues")
        .select("id,shipment_id,rule_code,severity,status,explanation,owner,due_at,created_at")
        .eq("organisation_id", organisation)
        .order("created_at", { ascending: false }),
      context.supabase
        .from("checklist_items")
        .select("shipment_id,doc_type,required,present")
        .eq("organisation_id", organisation),
      context.supabase
        .from("audit_events")
        .select("id,action,entity,entity_id,created_at")
        .eq("organisation_id", organisation)
        .order("created_at", { ascending: false })
        .limit(60),
    ]);

    const failure = [shipmentResult, partyResult, issueResult, checklistResult, auditResult].find(
      (result) => result.error,
    );
    if (failure?.error) throw new Error(failure.error.message);

    return NextResponse.json({
      role: context.role,
      shipments: shipmentResult.data ?? [],
      parties: partyResult.data ?? [],
      issues: issueResult.data ?? [],
      checklist: checklistResult.data ?? [],
      audit: auditResult.data ?? [],
    });
  } catch (error) {
    return errorResponse(error);
  }
}

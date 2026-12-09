import type { SupabaseClient } from "@supabase/supabase-js";
import { canApprove, evaluateGates, type GateEvaluation } from "../rules/gates";

export interface ApproveShipmentParams {
  supabase: SupabaseClient;
  organisationId: string;
  shipmentId: string;
  userId: string;
  role: string;
  comments?: string | null;
}

export type ApproveShipmentResult =
  | {
      ok: true;
      approval: Record<string, unknown>;
      evaluation: GateEvaluation;
    }
  | {
      ok: false;
      status: 400 | 403 | 404;
      error: string;
      evaluation?: GateEvaluation;
    };

export async function approveShipment(
  params: ApproveShipmentParams,
): Promise<ApproveShipmentResult> {
  const { supabase, organisationId, shipmentId, userId, role, comments } = params;

  const { data: shipment, error: shipmentError } = await supabase
    .from("shipments")
    .select("id")
    .eq("id", shipmentId)
    .eq("organisation_id", organisationId)
    .maybeSingle();

  if (shipmentError) throw new Error(shipmentError.message);
  if (!shipment) {
    return { ok: false, status: 404, error: "Shipment not found" };
  }

  const [documentsRes, claimsRes, issuesRes] = await Promise.all([
    supabase
      .from("documents")
      .select("id,doc_type,superseded")
      .eq("shipment_id", shipmentId)
      .eq("organisation_id", organisationId),
    supabase
      .from("claims")
      .select("id,document_id,fact,status,value")
      .eq("shipment_id", shipmentId)
      .eq("organisation_id", organisationId),
    supabase
      .from("issues")
      .select("id,severity,status,waiver_reason,explanation")
      .eq("shipment_id", shipmentId)
      .eq("organisation_id", organisationId),
  ]);

  for (const res of [documentsRes, claimsRes, issuesRes]) {
    if (res.error) throw new Error(res.error.message);
  }

  const evaluation = evaluateGates({
    documents: documentsRes.data ?? [],
    claims: claimsRes.data ?? [],
    issues: issuesRes.data ?? [],
  });

  const decisionCheck = canApprove(role, evaluation);
  if (!decisionCheck.allowed) {
    return {
      ok: false,
      status: role !== "owner" ? 403 : 400,
      error: decisionCheck.reason,
      evaluation,
    };
  }

  const { data: approval, error: approvalError } = await supabase
    .from("approvals")
    .insert({
      organisation_id: organisationId,
      shipment_id: shipmentId,
      approver: userId,
      decision: "approved",
      comments: comments ?? null,
    })
    .select("*")
    .single();

  if (approvalError) throw new Error(approvalError.message);

  const { error: auditError } = await supabase.from("audit_events").insert({
    organisation_id: organisationId,
    actor: userId,
    action: "shipment.approved",
    entity: "shipments",
    entity_id: shipmentId,
    before: null,
    after: {
      approval_id: approval.id,
      decision: "approved",
      comments: comments ?? null,
    },
  });

  if (auditError) throw new Error(auditError.message);

  return {
    ok: true,
    approval,
    evaluation,
  };
}

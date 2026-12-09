import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { randomBytes } from "node:crypto";
import { getServerContext } from "../../../../../src/lib/db/server";
import { errorResponse, requirePermission, writeAudit } from "../../../../../src/lib/api/handler";
import { evaluateGates } from "../../../../../src/lib/rules/gates";

const HOURS = 72;

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = z.object({ id: z.string().uuid() }).parse(await params);
    const context = await getServerContext(request);
    requirePermission(context, "handoff.create");

    const [documents, claims, issues, checklist] = await Promise.all([
      context.supabase.from("documents").select("id,doc_type,superseded").eq("shipment_id", id).eq("organisation_id", context.organisationId),
      context.supabase.from("claims").select("id,document_id,fact,status,value").eq("shipment_id", id).eq("organisation_id", context.organisationId),
      context.supabase.from("issues").select("id,severity,status,waiver_reason").eq("shipment_id", id).eq("organisation_id", context.organisationId),
      context.supabase.from("checklist_items").select("doc_type,required,present").eq("shipment_id", id).eq("organisation_id", context.organisationId),
    ]);
    for (const response of [documents, claims, issues, checklist]) {
      if (response.error) throw new Error(response.error.message);
    }

    const evaluation = evaluateGates({
      documents: documents.data ?? [],
      claims: claims.data ?? [],
      issues: issues.data ?? [],
      requiredDocuments: (checklist.data ?? []).filter((item) => item.required).map((item) => item.doc_type),
    });

    if (!evaluation.passed) {
      return NextResponse.json(
        {
          error: "The hand-off pack is blocked until every readiness gate passes.",
          evaluation,
        },
        { status: 409 },
      );
    }

    const token = randomBytes(24).toString("base64url");
    const expiresAt = new Date(Date.now() + HOURS * 60 * 60 * 1000).toISOString();

    const { data: link, error } = await context.supabase
      .from("handoff_links")
      .insert({
        organisation_id: context.organisationId,
        shipment_id: id,
        token,
        expires_at: expiresAt,
        created_by: context.userId,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);

    await writeAudit(context, {
      action: "handoff.created",
      entity: "handoff_links",
      entityId: link.id,
      after: { expires_at: expiresAt },
    });

    return NextResponse.json({
      link,
      url: `/handoff/${token}`,
      expiresAt,
      hours: HOURS,
    }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

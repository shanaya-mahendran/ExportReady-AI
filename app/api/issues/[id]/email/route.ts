import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerContext } from "../../../../../src/lib/db/server";
import { errorResponse, requirePermission, writeAudit } from "../../../../../src/lib/api/handler";
import { draftEmail } from "../../../../../src/lib/ai/explain";
import { buildEmailTemplate } from "../../../../../src/lib/report/email";
import type { DiscrepancyRecord } from "../../../../../src/lib/rules/route";

export const maxDuration = 60;

const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("draft"),
    recipient_role: z.enum(["buyer", "forwarder", "documentation_team"]).default("buyer"),
  }),
  z.object({
    action: z.literal("update"),
    subject: z.string().trim().min(1).max(200),
    body: z.string().trim().min(1).max(5000),
  }),
  z.object({ action: z.literal("approve") }),
]);

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = z.object({ id: z.string().uuid() }).parse(await params);
    const context = await getServerContext(request);
    const { data, error } = await context.supabase
      .from("email_drafts")
      .select("*")
      .eq("issue_id", id)
      .eq("organisation_id", context.organisationId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return NextResponse.json({ drafts: data ?? [] });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = z.object({ id: z.string().uuid() }).parse(await params);
    const body = bodySchema.parse(await request.json());
    const context = await getServerContext(request);

    const { data: issue, error } = await context.supabase
      .from("issues")
      .select("*")
      .eq("id", id)
      .eq("organisation_id", context.organisationId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!issue) return NextResponse.json({ error: "Issue not found" }, { status: 404 });

    if (body.action === "draft") {
      requirePermission(context, "email.draft");

      const { data: shipment } = await context.supabase
        .from("shipments")
        .select("shipment_reference")
        .eq("id", issue.shipment_id)
        .eq("organisation_id", context.organisationId)
        .maybeSingle();

      const record = (issue.values_compared ?? {
        rule: issue.rule_code ?? "unknown",
        severity: issue.severity,
        canonical: { doc: null, value: null, page: null },
        conflicts: [],
        suggested_fix: "ask buyer or forwarder",
        suggested_fix_document: issue.suggested_fix_document ?? null,
        confidence: "none",
      }) as DiscrepancyRecord;

      const template = buildEmailTemplate({
        shipmentReference: shipment?.shipment_reference ?? "this shipment",
        record,
        recipientRole: body.recipient_role,
        senderName: "Export documentation",
      });

      let subject = template.subject;
      let draftBody = template.body;
      let aiAssisted = false;

      const ai = await draftEmail(record, body.recipient_role).catch(() => null);
      if (ai && ai.status === "ok") {
        subject = ai.data.subject;
        draftBody = ai.data.body;
        aiAssisted = true;
      }

      const { data: draft, error: insertError } = await context.supabase
        .from("email_drafts")
        .insert({
          organisation_id: context.organisationId,
          shipment_id: issue.shipment_id,
          issue_id: id,
          subject,
          body: draftBody,
          status: "draft",
          ai_assisted: aiAssisted,
          created_by: context.userId,
        })
        .select("*")
        .single();
      if (insertError) throw new Error(insertError.message);

      await writeAudit(context, {
        action: "email.drafted",
        entity: "email_drafts",
        entityId: draft.id,
        after: { issue_id: id, ai_assisted: aiAssisted },
      });

      return NextResponse.json({ draft }, { status: 201 });
    }

    const { data: draft, error: draftError } = await context.supabase
      .from("email_drafts")
      .select("*")
      .eq("issue_id", id)
      .eq("organisation_id", context.organisationId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (draftError) throw new Error(draftError.message);
    if (!draft) return NextResponse.json({ error: "Draft an email first." }, { status: 404 });
    if (draft.status === "approved") {
      return NextResponse.json({ error: "This draft is already approved." }, { status: 400 });
    }

    if (body.action === "update") {
      requirePermission(context, "email.draft");
      const { data: updated, error: updateError } = await context.supabase
        .from("email_drafts")
        .update({ subject: body.subject, body: body.body })
        .eq("id", draft.id)
        .eq("organisation_id", context.organisationId)
        .select("*")
        .single();
      if (updateError) throw new Error(updateError.message);
      return NextResponse.json({ draft: updated });
    }

    // approve
    requirePermission(context, "email.approve");
    const { data: approved, error: approveError } = await context.supabase
      .from("email_drafts")
      .update({
        status: "approved",
        approved_by: context.userId,
        approved_at: new Date().toISOString(),
      })
      .eq("id", draft.id)
      .eq("organisation_id", context.organisationId)
      .select("*")
      .single();
    if (approveError) throw new Error(approveError.message);

    await context.supabase.from("approvals").insert({
      organisation_id: context.organisationId,
      shipment_id: issue.shipment_id,
      approver: context.userId,
      kind: "email",
      decision: "approved",
      comments: `Email draft for issue ${id}`,
    });

    await writeAudit(context, {
      action: "email.approved",
      entity: "email_drafts",
      entityId: draft.id,
      before: { status: draft.status },
      after: { status: "approved", approved_by: context.userId },
    });

    return NextResponse.json({ draft: approved });
  } catch (error) {
    return errorResponse(error);
  }
}

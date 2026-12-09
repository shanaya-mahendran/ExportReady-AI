import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerContext } from "../../../../../src/lib/db/server";
import { errorResponse, requirePermission, writeAudit } from "../../../../../src/lib/api/handler";

const bodySchema = z.object({
  doc_type: z.string().trim().min(1).max(60),
  present: z.boolean(),
  note: z.string().trim().max(500).nullable().optional(),
});

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = z.object({ id: z.string().uuid() }).parse(await params);
    const body = bodySchema.parse(await request.json());
    const context = await getServerContext(request);
    requirePermission(context, "checklist.update");

    const { data: document } = await context.supabase
      .from("documents")
      .select("id")
      .eq("shipment_id", id)
      .eq("organisation_id", context.organisationId)
      .eq("doc_type", body.doc_type)
      .eq("superseded", false)
      .limit(1)
      .maybeSingle();

    const { data: item, error } = await context.supabase
      .from("checklist_items")
      .update({
        present: body.present,
        note: body.note ?? null,
        source_document_id: body.present ? (document?.id ?? null) : null,
        last_reviewed_at: new Date().toISOString(),
      })
      .eq("shipment_id", id)
      .eq("organisation_id", context.organisationId)
      .eq("doc_type", body.doc_type)
      .select("*")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!item) return NextResponse.json({ error: "Checklist item not found" }, { status: 404 });

    await writeAudit(context, {
      action: "checklist.updated",
      entity: "checklist_items",
      entityId: item.id,
      after: { doc_type: body.doc_type, present: body.present },
    });

    return NextResponse.json({ item });
  } catch (error) {
    return errorResponse(error);
  }
}

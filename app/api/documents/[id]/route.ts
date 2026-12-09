import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerContext } from "../../../../src/lib/db/server";
import { errorResponse, requirePermission, writeAudit } from "../../../../src/lib/api/handler";

const docTypeSchema = z.enum([
  "invoice",
  "packing_list",
  "bill_of_lading",
  "air_waybill",
  "purchase_order",
  "certificate",
  "unknown",
]);

/** Returns a signed, time-limited link. The bucket is private. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = z.object({ id: z.string().uuid() }).parse(await params);
    const context = await getServerContext(request);

    const { data: document, error } = await context.supabase
      .from("documents")
      .select("id,storage_path,doc_type,version")
      .eq("id", id)
      .eq("organisation_id", context.organisationId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!document) return NextResponse.json({ error: "Document not found" }, { status: 404 });

    const expiresIn = 60 * 10;
    const signed = await context.supabase.storage
      .from("documents")
      .createSignedUrl(document.storage_path, expiresIn);
    if (signed.error) throw new Error(signed.error.message);

    return NextResponse.json({
      url: signed.data.signedUrl,
      expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
      document,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

/** Confirms or changes the document type. Required before review. */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = z.object({ id: z.string().uuid() }).parse(await params);
    const body = z.object({ doc_type: docTypeSchema }).parse(await request.json());
    const context = await getServerContext(request);
    requirePermission(context, "document.confirm_type");

    const { data: document, error } = await context.supabase
      .from("documents")
      .select("*")
      .eq("id", id)
      .eq("organisation_id", context.organisationId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!document) return NextResponse.json({ error: "Document not found" }, { status: 404 });

    const { data: updated, error: updateError } = await context.supabase
      .from("documents")
      .update({ doc_type: body.doc_type, doc_type_confirmed: true })
      .eq("id", id)
      .eq("organisation_id", context.organisationId)
      .select("*")
      .single();
    if (updateError) throw new Error(updateError.message);

    await writeAudit(context, {
      action: "document.type_confirmed",
      entity: "documents",
      entityId: id,
      before: { doc_type: document.doc_type, doc_type_confirmed: document.doc_type_confirmed },
      after: { doc_type: updated.doc_type, doc_type_confirmed: true },
    });

    return NextResponse.json({ document: updated });
  } catch (error) {
    return errorResponse(error);
  }
}

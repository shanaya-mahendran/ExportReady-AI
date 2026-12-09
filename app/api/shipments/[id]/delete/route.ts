import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerContext } from "../../../../../src/lib/db/server";
import { errorResponse, requirePermission, writeAudit } from "../../../../../src/lib/api/handler";

/**
 * Delete my data. Manager only.
 *
 * Removes the files, the claims and every derived output. The deletion audit
 * event is written after the data is gone and stays in the audit trail.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = z.object({ id: z.string().uuid() }).parse(await params);
    const context = await getServerContext(request);
    requirePermission(context, "data.delete");

    const { data: shipment, error } = await context.supabase
      .from("shipments")
      .select("id,shipment_reference,status")
      .eq("id", id)
      .eq("organisation_id", context.organisationId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!shipment) return NextResponse.json({ error: "Shipment not found" }, { status: 404 });

    const { data: documents } = await context.supabase
      .from("documents")
      .select("id,storage_path")
      .eq("shipment_id", id)
      .eq("organisation_id", context.organisationId);

    const paths = (documents ?? []).map((document) => document.storage_path);
    if (paths.length > 0) {
      const removed = await context.supabase.storage.from("documents").remove(paths);
      if (removed.error) throw new Error(removed.error.message);
    }

    const { error: deletionError } = await context.supabase
      .from("deletion_requests")
      .insert({
        organisation_id: context.organisationId,
        shipment_id: id,
        requested_by: context.userId,
        completed_at: new Date().toISOString(),
      });
    if (deletionError) throw new Error(deletionError.message);

    // Cascades remove documents, claims, checks, issues, drafts, links and checklist items.
    const { error: deleteError } = await context.supabase
      .from("shipments")
      .delete()
      .eq("id", id)
      .eq("organisation_id", context.organisationId);
    if (deleteError) throw new Error(deleteError.message);

    await writeAudit(context, {
      action: "shipment.data_deleted",
      entity: "shipments",
      entityId: id,
      before: {
        shipment_reference: shipment.shipment_reference,
        status: shipment.status,
        document_count: paths.length,
      },
      after: { deleted: true },
    });

    return NextResponse.json({
      deleted: true,
      documentCount: paths.length,
      message: "The shipment, its files and its derived outputs were deleted. The deletion event stays in the audit trail.",
    });
  } catch (error) {
    return errorResponse(error);
  }
}

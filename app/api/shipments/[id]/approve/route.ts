import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerContext } from "../../../../../src/lib/db/server";
import { errorResponse, requirePermission, writeAudit } from "../../../../../src/lib/api/handler";
import { approveShipment } from "../../../../../src/lib/report/approve";

const approveBodySchema = z.object({
  comments: z.string().max(1000).optional(),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = z.object({ id: z.string().uuid() }).parse(await params);
    const rawBody = await request.json().catch(() => ({}));
    const body = approveBodySchema.parse(rawBody);

    const context = await getServerContext(request);
    requirePermission(context, "shipment.approve");

    const result = await approveShipment({
      supabase: context.supabase,
      organisationId: context.organisationId,
      shipmentId: id,
      userId: context.userId,
      role: context.role,
      comments: body.comments,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, evaluation: result.evaluation },
        { status: result.status },
      );
    }

    const { error: statusError } = await context.supabase
      .from("shipments")
      .update({ status: "approved", approved_at: new Date().toISOString() })
      .eq("id", id)
      .eq("organisation_id", context.organisationId);
    if (statusError) throw new Error(statusError.message);

    await writeAudit(context, {
      action: "shipment.status_changed",
      entity: "shipments",
      entityId: id,
      after: { status: "approved" },
    });

    return NextResponse.json({
      approval: result.approval,
      evaluation: result.evaluation,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerContext } from "../../../../src/lib/db/server";
import { errorResponse, requirePermission, writeAudit } from "../../../../src/lib/api/handler";

const bodySchema = z.object({
  action: z.enum(["confirm", "correct"]),
  value: z.unknown().optional(),
  unit: z.string().trim().nullable().optional(),
});

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = z.object({ id: z.string().uuid() }).parse(await params);
    const body = bodySchema.parse(await request.json());
    const context = await getServerContext(request);
    requirePermission(context, body.action === "confirm" ? "claim.confirm" : "claim.correct");

    const { data: claim, error } = await context.supabase
      .from("claims")
      .select("*")
      .eq("id", id)
      .eq("organisation_id", context.organisationId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!claim) return NextResponse.json({ error: "Claim not found" }, { status: 404 });

    if (body.action === "correct" && body.value === undefined) {
      return NextResponse.json({ error: "A corrected value is required." }, { status: 400 });
    }

    const update = body.action === "confirm"
      ? { status: "confirmed", confirmed_by: context.userId, confirmed_at: new Date().toISOString() }
      : {
          status: "corrected",
          value: body.value,
          unit: body.unit ?? claim.unit,
          confirmed_by: context.userId,
          confirmed_at: new Date().toISOString(),
        };

    const { data: updated, error: updateError } = await context.supabase
      .from("claims")
      .update(update)
      .eq("id", id)
      .eq("organisation_id", context.organisationId)
      .select("*")
      .single();
    if (updateError) throw new Error(updateError.message);

    await writeAudit(context, {
      action: `claim.${body.action}`,
      entity: "claims",
      entityId: id,
      before: { status: claim.status, value: claim.value },
      after: { status: updated.status, value: updated.value },
    });

    return NextResponse.json({ claim: updated });
  } catch (error) {
    return errorResponse(error);
  }
}

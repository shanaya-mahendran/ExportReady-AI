import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerContext } from "../../../../src/lib/db/server";
import { errorResponse, requirePermission, writeAudit } from "../../../../src/lib/api/handler";

const bodySchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(100),
  due_at: z.string().datetime().optional(),
});

/** Assigns several issues to the caller in one step. Each change is audited. */
export async function POST(request: NextRequest) {
  try {
    const body = bodySchema.parse(await request.json());
    const context = await getServerContext(request);
    requirePermission(context, "issue.assign");

    const dueAt = body.due_at ?? new Date(Date.now() + 3 * 86400000).toISOString();

    const { data: updated, error } = await context.supabase
      .from("issues")
      .update({ status: "assigned", owner: context.userId, due_at: dueAt })
      .in("id", body.ids)
      .eq("organisation_id", context.organisationId)
      .in("status", ["open", "assigned", "in_progress", "rechecked"])
      .select("id");
    if (error) throw new Error(error.message);

    for (const issue of updated ?? []) {
      await writeAudit(context, {
        action: "issue.assign",
        entity: "issues",
        entityId: issue.id,
        after: { status: "assigned", due_at: dueAt, bulk: true },
      });
    }

    return NextResponse.json({ updated: (updated ?? []).length, dueAt });
  } catch (error) {
    return errorResponse(error);
  }
}

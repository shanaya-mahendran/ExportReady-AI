import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerContext } from "../../../src/lib/db/server";
import { errorResponse, requirePermission, writeAudit } from "../../../src/lib/api/handler";

/** Team members in the caller's organisation. Read for every role. */
export async function GET(request: NextRequest) {
  try {
    const context = await getServerContext(request);

    const [profiles, organisation] = await Promise.all([
      context.supabase
        .from("profiles")
        .select("id,user_id,role,display_name,created_at")
        .eq("organisation_id", context.organisationId)
        .order("created_at"),
      context.supabase
        .from("organisations")
        .select("id,name,created_at")
        .eq("id", context.organisationId)
        .maybeSingle(),
    ]);
    if (profiles.error) throw new Error(profiles.error.message);
    if (organisation.error) throw new Error(organisation.error.message);

    return NextResponse.json({
      role: context.role,
      members: profiles.data ?? [],
      organisation: organisation.data ?? null,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

const roleSchema = z.object({ profile_id: z.string().uuid(), role: z.enum(["owner", "documentation", "viewer"]) });

/** Changes a member's role. Owner only, and audited. */
export async function PATCH(request: NextRequest) {
  try {
    const body = roleSchema.parse(await request.json());
    const context = await getServerContext(request);
    requirePermission(context, "shipment.approve");

    const { data: before, error: readError } = await context.supabase
      .from("profiles")
      .select("id,role")
      .eq("id", body.profile_id)
      .eq("organisation_id", context.organisationId)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!before) return NextResponse.json({ error: "Member not found" }, { status: 404 });

    const { data: updated, error } = await context.supabase
      .from("profiles")
      .update({ role: body.role })
      .eq("id", body.profile_id)
      .eq("organisation_id", context.organisationId)
      .select("id,user_id,role,display_name")
      .single();
    if (error) throw new Error(error.message);

    await writeAudit(context, {
      action: "member.role_changed",
      entity: "profiles",
      entityId: body.profile_id,
      before: { role: before.role },
      after: { role: updated.role },
    });

    return NextResponse.json({ member: updated });
  } catch (error) {
    return errorResponse(error);
  }
}

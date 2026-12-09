import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerContext } from "../../../src/lib/db/server";
import { errorResponse, requirePermission, writeAudit } from "../../../src/lib/api/handler";

/** Approved buyer name variants for the organisation. */
export async function GET(request: NextRequest) {
  try {
    const context = await getServerContext(request);
    const { data, error } = await context.supabase
      .from("buyer_aliases")
      .select("id,canonical_name,alias,approved_by,approved_at")
      .eq("organisation_id", context.organisationId)
      .order("approved_at", { ascending: false });
    if (error) throw new Error(error.message);
    return NextResponse.json({ role: context.role, aliases: data ?? [] });
  } catch (error) {
    return errorResponse(error);
  }
}

const aliasSchema = z.object({
  canonical_name: z.string().trim().min(1).max(200),
  alias: z.string().trim().min(1).max(200),
});

/** Approves a name variant. Approver only, and audited. */
export async function POST(request: NextRequest) {
  try {
    const body = aliasSchema.parse(await request.json());
    const context = await getServerContext(request);
    requirePermission(context, "alias.approve");

    if (body.canonical_name.toLowerCase() === body.alias.toLowerCase()) {
      return NextResponse.json({ error: "The alias is the same as the buyer name." }, { status: 400 });
    }

    const { data, error } = await context.supabase
      .from("buyer_aliases")
      .insert({
        organisation_id: context.organisationId,
        canonical_name: body.canonical_name,
        alias: body.alias,
        approved_by: context.userId,
      })
      .select("id,canonical_name,alias,approved_by,approved_at")
      .single();
    if (error) throw new Error(error.message);

    await writeAudit(context, {
      action: "buyer_alias.approved",
      entity: "buyer_aliases",
      entityId: data.id,
      after: { canonical_name: data.canonical_name, alias: data.alias },
    });

    return NextResponse.json({ alias: data }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

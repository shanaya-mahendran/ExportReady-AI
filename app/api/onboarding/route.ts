import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerContext } from "../../../src/lib/db/server";
import { errorResponse, writeAudit } from "../../../src/lib/api/handler";

const bodySchema = z.object({
  full_name: z.string().trim().min(2).max(120),
  role: z.enum(["documentation", "owner"]),
  organisation_name: z.string().trim().min(2).max(120).optional(),
  join_organisation: z.string().trim().min(2).max(120).optional(),
});

/**
 * Creates the profile for a new sign-up, and the organisation when the person
 * starts one. Researcher is not accepted here: it exists only through the seed.
 */
export async function POST(request: NextRequest) {
  try {
    const body = bodySchema.parse(await request.json());
    const context = await getServerContext(request);

    const { data: existing } = await context.supabase
      .from("profiles")
      .select("id")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (existing) {
      return NextResponse.json({ error: "This account already has a profile." }, { status: 409 });
    }

    let organisationId: string | null = null;

    if (body.join_organisation) {
      const { data: organisation, error } = await context.supabase
        .from("organisations")
        .select("id,name")
        .ilike("name", body.join_organisation)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!organisation) {
        return NextResponse.json(
          { error: `No organisation is named "${body.join_organisation}". Ask your manager for the exact name.` },
          { status: 404 },
        );
      }
      organisationId = organisation.id;
    } else {
      const name = body.organisation_name ?? `${body.full_name}'s organisation`;
      const { data: organisation, error } = await context.supabase
        .from("organisations")
        .insert({ name })
        .select("id,name")
        .single();
      if (error) throw new Error(error.message);
      organisationId = organisation.id;
    }

    const { error: profileError } = await context.supabase.from("profiles").insert({
      organisation_id: organisationId,
      user_id: context.userId,
      role: body.role,
      display_name: body.full_name,
    });
    if (profileError) throw new Error(profileError.message);

    await writeAudit(
      { ...context, organisationId: organisationId as string },
      {
        action: "member.joined",
        entity: "profiles",
        after: { role: body.role, display_name: body.full_name },
      },
    );

    return NextResponse.json({ organisationId, role: body.role }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

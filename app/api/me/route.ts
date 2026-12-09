import { NextRequest, NextResponse } from "next/server";
import { getServerContext } from "../../../src/lib/db/server";
import { errorResponse } from "../../../src/lib/api/handler";

/** The signed-in person: name, role, email and organisation. */
export async function GET(request: NextRequest) {
  try {
    const context = await getServerContext(request);

    const [profile, organisation, user] = await Promise.all([
      context.supabase
        .from("profiles")
        .select("display_name,role")
        .eq("user_id", context.userId)
        .maybeSingle(),
      context.supabase
        .from("organisations")
        .select("id,name")
        .eq("id", context.organisationId)
        .maybeSingle(),
      context.supabase.auth.admin.getUserById(context.userId),
    ]);
    if (profile.error) throw new Error(profile.error.message);
    if (organisation.error) throw new Error(organisation.error.message);

    return NextResponse.json({
      userId: context.userId,
      email: user.data?.user?.email ?? null,
      role: context.role,
      displayName: profile.data?.display_name ?? null,
      organisation: organisation.data ?? null,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

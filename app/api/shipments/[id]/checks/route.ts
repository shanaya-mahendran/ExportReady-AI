import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerContext } from "../../../../../src/lib/db/server";
import { errorResponse, requirePermission } from "../../../../../src/lib/api/handler";
import { runChecks } from "../../../../../src/lib/pipeline";

export const maxDuration = 60;

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = z.object({ id: z.string().uuid() }).parse(await params);
    const context = await getServerContext(request);
    requirePermission(context, "document.upload");

    const summary = await runChecks(context.supabase, id, context.organisationId, context.userId);
    return NextResponse.json({ summary });
  } catch (error) {
    return errorResponse(error);
  }
}

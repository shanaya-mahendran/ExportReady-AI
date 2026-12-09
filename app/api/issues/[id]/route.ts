import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerContext } from "../../../../src/lib/db/server";
import { errorResponse, requirePermission, writeAudit } from "../../../../src/lib/api/handler";
import { evaluateIssueTransition, type IssueStatus } from "../../../../src/lib/workflow/issues";
import { runChecks } from "../../../../src/lib/pipeline";

const bodySchema = z.object({
  action: z.enum(["assign", "start", "recheck", "resolve", "override"]),
  owner_id: z.string().uuid().nullable().optional(),
  due_at: z.string().datetime().nullable().optional(),
  reason: z.string().trim().max(1000).optional(),
});

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = z.object({ id: z.string().uuid() }).parse(await params);
    const body = bodySchema.parse(await request.json());
    const context = await getServerContext(request);

    const { data: issue, error } = await context.supabase
      .from("issues")
      .select("*")
      .eq("id", id)
      .eq("organisation_id", context.organisationId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!issue) return NextResponse.json({ error: "Issue not found" }, { status: 404 });

    const target: Record<string, IssueStatus> = {
      assign: "assigned",
      start: "in_progress",
      recheck: "rechecked",
      resolve: "resolved",
      override: "overridden",
    };

    if (body.action === "override") {
      requirePermission(context, "issue.override");
    } else {
      requirePermission(context, "issue.assign");
    }

    let rulePassesAfterRerun = false;
    if (body.action === "recheck" || body.action === "resolve") {
      await runChecks(context.supabase, issue.shipment_id, context.organisationId, context.userId);
      const { data: latest, error: latestError } = await context.supabase
        .from("checks")
        .select("result,rule_code,created_at")
        .eq("shipment_id", issue.shipment_id)
        .eq("organisation_id", context.organisationId)
        .eq("rule_code", issue.rule_code ?? "")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (latestError) throw new Error(latestError.message);
      rulePassesAfterRerun = latest?.result === "pass";
    }

    const assignedOwner = body.owner_id ?? issue.owner ?? context.userId;

    const check = evaluateIssueTransition(issue.status as IssueStatus, target[body.action], {
      role: context.role,
      ownerId: assignedOwner,
      dueAt: body.due_at ?? issue.due_at,
      reason: body.reason,
      actorId: context.userId,
      rulePassesAfterRerun,
    });

    if (!check.allowed) {
      return NextResponse.json({ error: check.reason }, { status: 400 });
    }

    const now = new Date().toISOString();
    const update: Record<string, unknown> = { status: target[body.action] };

    if (body.action === "assign") {
      update.owner = assignedOwner;
      update.due_at = body.due_at ?? issue.due_at;
    }
    if (body.action === "resolve") {
      update.resolved_at = now;
      update.resolved_by = context.userId;
    }
    if (body.action === "override") {
      update.waiver_reason = body.reason;
      update.waived_by = context.userId;
      update.waived_at = now;
    }

    const { data: updated, error: updateError } = await context.supabase
      .from("issues")
      .update(update)
      .eq("id", id)
      .eq("organisation_id", context.organisationId)
      .select("*")
      .single();
    if (updateError) throw new Error(updateError.message);

    await writeAudit(context, {
      action: `issue.${body.action}`,
      entity: "issues",
      entityId: id,
      before: { status: issue.status, owner: issue.owner, due_at: issue.due_at },
      after: { status: updated.status, owner: updated.owner, due_at: updated.due_at, reason: body.reason ?? null },
    });

    return NextResponse.json({ issue: updated });
  } catch (error) {
    return errorResponse(error);
  }
}

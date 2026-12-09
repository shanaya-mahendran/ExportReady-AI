import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AuthError, type ServerContext } from "../db/server";
import { requireRole, type Action } from "../auth/permissions";

export function errorResponse(error: unknown): NextResponse {
  if (error instanceof AuthError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof ZodError) {
    const message = error.issues
      .map((issue) => `${issue.path.join(".") || "body"}: ${issue.message}`)
      .join("; ");
    return NextResponse.json({ error: message }, { status: 400 });
  }
  const message = error instanceof Error ? error.message : String(error);
  return NextResponse.json({ error: message }, { status: 400 });
}

/** Server-side role check. The UI check is a convenience, not the control. */
export function requirePermission(context: ServerContext, action: Action): void {
  const check = requireRole(context.role, action);
  if (!check.ok) {
    throw new AuthError(check.reason, 403);
  }
}

export async function writeAudit(
  context: ServerContext,
  event: {
    action: string;
    entity: string;
    entityId?: string | null;
    before?: unknown;
    after?: unknown;
  },
): Promise<void> {
  const { error } = await context.supabase.from("audit_events").insert({
    organisation_id: context.organisationId,
    actor: context.userId,
    action: event.action,
    entity: event.entity,
    entity_id: event.entityId ?? null,
    before: event.before ?? null,
    after: event.after ?? null,
  });
  if (error) throw new Error(`Could not write the audit event: ${error.message}`);
}

/**
 * Issue lifecycle.
 *
 * Open -> Assigned (owner and due date) -> Fix in progress -> Re-checked
 *      -> Resolved or Overridden.
 *
 * Resolved only when the re-run rule passes. Overridden only by an approver
 * with a written reason, and the override is audited.
 */

export const ISSUE_STATUSES = [
  "open",
  "assigned",
  "in_progress",
  "rechecked",
  "resolved",
  "overridden",
] as const;

export type IssueStatus = (typeof ISSUE_STATUSES)[number];

export const ISSUE_STATUS_LABELS: Record<IssueStatus, string> = {
  open: "Open",
  assigned: "Assigned",
  in_progress: "Fix in progress",
  rechecked: "Re-checked",
  resolved: "Resolved",
  overridden: "Overridden",
};

export interface IssueState {
  status: string;
  severity: string;
  owner?: string | null;
  due_at?: string | null;
  waiver_reason?: string | null;
  waived_by?: string | null;
}

export interface IssueTransitionContext {
  role: string | null | undefined;
  ownerId?: string | null;
  dueAt?: string | null;
  reason?: string | null;
  actorId?: string | null;
  /** True when the rule passed on the latest check run. */
  rulePassesAfterRerun?: boolean;
}

const ALLOWED: Record<IssueStatus, IssueStatus[]> = {
  open: ["assigned", "overridden"],
  assigned: ["in_progress", "overridden"],
  in_progress: ["rechecked", "overridden"],
  rechecked: ["resolved", "in_progress", "overridden"],
  resolved: [],
  overridden: [],
};

export function evaluateIssueTransition(
  from: IssueStatus,
  to: IssueStatus,
  context: IssueTransitionContext,
): { allowed: boolean; reason: string } {
  if (!ALLOWED[from]?.includes(to)) {
    return {
      allowed: false,
      reason: `Cannot move an issue from ${ISSUE_STATUS_LABELS[from]} to ${ISSUE_STATUS_LABELS[to]}.`,
    };
  }

  if (to === "assigned") {
    if (!context.ownerId) return { allowed: false, reason: "Choose an owner before assigning the issue." };
    if (!context.dueAt) return { allowed: false, reason: "Set a due date before assigning the issue." };
    return { allowed: true, reason: "Owner and due date are set." };
  }

  if (to === "resolved") {
    if (!context.rulePassesAfterRerun) {
      return {
        allowed: false,
        reason: "The rule did not pass on the latest check run. Re-check before you resolve.",
      };
    }
    return { allowed: true, reason: "The rule passed on the latest check run." };
  }

  if (to === "overridden") {
    if (context.role !== "owner") {
      return { allowed: false, reason: "Only an approver with the owner role can override a critical issue." };
    }
    if (!context.reason || context.reason.trim().length < 10) {
      return { allowed: false, reason: "Write a reason of at least 10 characters for the override." };
    }
    if (!context.actorId) {
      return { allowed: false, reason: "A named approver is required for an override." };
    }
    return { allowed: true, reason: "An approver gave a written reason." };
  }

  return { allowed: true, reason: "Allowed." };
}

export function isOverdue(issue: IssueState, now: Date = new Date()): boolean {
  if (!issue.due_at) return false;
  if (issue.status === "resolved" || issue.status === "overridden") return false;
  return new Date(issue.due_at).getTime() < now.getTime();
}

export function isBlocking(issue: IssueState): boolean {
  if (issue.severity !== "critical") return false;
  if (issue.status === "resolved") return false;
  if (issue.status === "overridden") {
    return !(issue.waiver_reason ?? "").trim();
  }
  return true;
}

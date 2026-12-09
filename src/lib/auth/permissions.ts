/**
 * Role permissions. Enforced on the server, never only in the UI.
 *
 * documentation officer: upload, confirm, resolve, request approval
 * owner (exporter manager / approver): approve, override, delete data
 * viewer (CHA): read only
 */

export type Role = "owner" | "documentation" | "viewer" | "researcher";

export const ACTIONS = [
  "shipment.create",
  "shipment.update",
  "document.upload",
  "document.confirm_type",
  "claim.confirm",
  "claim.correct",
  "issue.assign",
  "issue.resolve",
  "issue.override",
  "email.draft",
  "email.approve",
  "checklist.update",
  "alias.approve",
  "report.generate",
  "handoff.create",
  "shipment.approve",
  "data.delete",
] as const;

export type Action = (typeof ACTIONS)[number];

const DOCUMENTATION: Action[] = [
  "shipment.create",
  "shipment.update",
  "document.upload",
  "document.confirm_type",
  "claim.confirm",
  "claim.correct",
  "issue.assign",
  "issue.resolve",
  "email.draft",
  "checklist.update",
  "report.generate",
  "handoff.create",
];

const OWNER: Action[] = [...DOCUMENTATION, "issue.override", "email.approve", "alias.approve", "shipment.approve", "data.delete"];

const VIEWER: Action[] = ["report.generate"];

/** Researcher reads the evaluation. It changes nothing. */
const RESEARCHER: Action[] = [];

const MATRIX: Record<Role, Action[]> = {
  owner: OWNER,
  documentation: DOCUMENTATION,
  viewer: VIEWER,
  researcher: RESEARCHER,
};

export function can(role: string | null | undefined, action: Action): boolean {
  if (!role) return false;
  const allowed = MATRIX[role as Role];
  if (!allowed) return false;
  return allowed.includes(action);
}

export function requireRole(role: string | null | undefined, action: Action): { ok: true } | { ok: false; reason: string } {
  if (can(role, action)) return { ok: true };
  return {
    ok: false,
    reason: `Your role (${role ?? "none"}) cannot ${action.replace(".", " ")}.`,
  };
}

export function isReadOnly(role: string | null | undefined): boolean {
  return role === "viewer" || role === "researcher";
}

/** The label a person sees for a role. */
export const ROLE_LABELS: Record<Role, string> = {
  owner: "Exporter Manager",
  documentation: "Documentation Officer",
  viewer: "Viewer",
  researcher: "Researcher",
};

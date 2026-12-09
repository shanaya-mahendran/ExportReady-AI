/**
 * Shapes and display helpers shared by the workspace pages.
 * Pure functions only: no fetching, no React.
 */

export interface OverviewShipment {
  id: string;
  shipment_reference: string | null;
  status: string;
  created_at: string;
  approved_at: string | null;
  profile: Record<string, unknown> | null;
}

export interface OverviewParty {
  shipment_id: string;
  party_type: string;
  legal_name: string | null;
}

export type Severity = "critical" | "warning" | "info";

export interface OverviewIssue {
  id: string;
  shipment_id: string;
  rule_code: string | null;
  severity: Severity;
  status: string;
  explanation: string | null;
  owner: string | null;
  due_at: string | null;
  created_at: string;
}

export interface OverviewChecklistItem {
  shipment_id: string;
  doc_type: string;
  required: boolean;
  present: boolean;
}

export interface OverviewAuditEvent {
  id: string;
  action: string;
  entity: string;
  entity_id: string | null;
  created_at: string;
}

export interface OverviewPayload {
  role: string;
  shipments: OverviewShipment[];
  parties: OverviewParty[];
  issues: OverviewIssue[];
  checklist: OverviewChecklistItem[];
  audit: OverviewAuditEvent[];
}

export const STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  collecting: "Collecting documents",
  extracting: "Reading documents",
  under_review: "Under review",
  issues_open: "Issues open",
  ready_for_approval: "Ready for approval",
  approved: "Approved",
  handed_off: "Handed off",
  closed: "Closed",
};

export const DOC_LABELS: Record<string, string> = {
  invoice: "Commercial invoice",
  commercial_invoice: "Commercial invoice",
  packing_list: "Packing list",
  bill_of_lading: "Bill of lading",
  air_waybill: "Air waybill",
  purchase_order: "Purchase order",
  certificate: "Certificate",
  unknown: "Unknown type",
};

export const ISSUE_STATUS_LABELS: Record<string, string> = {
  open: "Open",
  assigned: "Assigned",
  in_progress: "Fix in progress",
  rechecked: "Re-checked",
  resolved: "Resolved",
  overridden: "Overridden",
};

export const OPEN_ISSUE_STATUSES = ["open", "assigned", "in_progress", "rechecked"];

export const SEVERITY_LABELS: Record<Severity, string> = {
  critical: "Critical",
  warning: "Warning",
  info: "Info",
};

/** Colour is never the only signal: the caller must also show the words. */
export const SEVERITY_CLASSES: Record<Severity, string> = {
  critical: "border-critical bg-critical-bg text-critical",
  warning: "border-warning bg-warning-bg text-warning",
  info: "border-info bg-info-bg text-info",
};

export function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status;
}

export function docLabel(docType: string): string {
  return DOC_LABELS[docType] ?? docType.replace(/_/g, " ");
}

export function isOpenIssue(issue: { status: string }): boolean {
  return OPEN_ISSUE_STATUSES.includes(issue.status);
}

export function isOverdue(issue: { due_at: string | null; status: string }): boolean {
  if (!issue.due_at || !isOpenIssue(issue)) return false;
  return new Date(issue.due_at).getTime() < Date.now();
}

export function severityRank(issue: { severity: Severity }): number {
  if (issue.severity === "critical") return 0;
  if (issue.severity === "warning") return 1;
  return 2;
}

export function formatDate(value: string | null): string {
  if (!value) return "Not set";
  return new Date(value).toLocaleDateString();
}

export function formatDateTime(value: string | null): string {
  if (!value) return "Not set";
  return new Date(value).toLocaleString();
}

/** A short, human action label for the audit table. */
export function auditLabel(action: string): string {
  return action.replace(/[._]/g, " ").replace(/^./, (letter) => letter.toUpperCase());
}

/**
 * Shipment state machine.
 *
 * Draft -> Collecting -> Extracting -> Under review -> Issues open
 *       <-> Ready for approval -> Approved -> Handed off -> Closed
 *
 * Pure functions. The server and the tests use the same code.
 */

import { evaluateGates, type GateClaim, type GateDocument, type GateIssue } from "../rules/gates";

export const SHIPMENT_STATUSES = [
  "draft",
  "collecting",
  "extracting",
  "under_review",
  "issues_open",
  "ready_for_approval",
  "approved",
  "handed_off",
  "closed",
] as const;

export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];

export const STATUS_LABELS: Record<ShipmentStatus, string> = {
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

export interface TransitionDocument extends GateDocument {
  processing_status?: string;
  doc_type_confirmed?: boolean;
}

export interface TransitionClaim extends GateClaim {
  document_id?: string;
}

export interface TransitionIssue extends GateIssue {
  status: string;
}

export interface TransitionContext {
  documents: TransitionDocument[];
  claims: TransitionClaim[];
  issues: TransitionIssue[];
  checklist?: Array<{ doc_type: string; required: boolean; present: boolean }>;
  approverId?: string | null;
  handoffLinkId?: string | null;
}

export interface TransitionResult {
  allowed: boolean;
  reason: string;
}

const ALLOWED: Record<ShipmentStatus, ShipmentStatus[]> = {
  draft: ["collecting"],
  collecting: ["extracting", "draft"],
  extracting: ["under_review", "collecting"],
  under_review: ["issues_open", "ready_for_approval", "extracting"],
  issues_open: ["ready_for_approval", "under_review"],
  ready_for_approval: ["approved", "issues_open", "under_review"],
  approved: ["handed_off", "under_review"],
  handed_off: ["closed", "under_review"],
  closed: [],
};

function activeDocuments(context: TransitionContext): TransitionDocument[] {
  return context.documents.filter((document) => !document.superseded);
}

function requiredFromChecklist(context: TransitionContext): string[] | undefined {
  if (!context.checklist || context.checklist.length === 0) return undefined;
  return context.checklist.filter((item) => item.required).map((item) => item.doc_type);
}

function checklistComplete(context: TransitionContext): { complete: boolean; missing: string[] } {
  if (!context.checklist || context.checklist.length === 0) {
    return { complete: false, missing: ["checklist not started"] };
  }
  const missing = context.checklist
    .filter((item) => item.required && !item.present)
    .map((item) => item.doc_type);
  return { complete: missing.length === 0, missing };
}

function gatesPass(context: TransitionContext) {
  return evaluateGates({
    documents: context.documents,
    claims: context.claims,
    issues: context.issues,
    requiredDocuments: requiredFromChecklist(context),
  });
}

export function evaluateTransition(
  from: ShipmentStatus,
  to: ShipmentStatus,
  context: TransitionContext,
): TransitionResult {
  if (from === to) {
    return { allowed: false, reason: `Shipment is already ${STATUS_LABELS[from].toLowerCase()}.` };
  }

  if (!ALLOWED[from].includes(to)) {
    return {
      allowed: false,
      reason: `Cannot move from ${STATUS_LABELS[from]} to ${STATUS_LABELS[to]}.`,
    };
  }

  switch (to) {
    case "collecting": {
      const typed = activeDocuments(context).filter(
        (document) => document.doc_type && document.doc_type !== "unknown",
      );
      if (typed.length === 0) {
        return {
          allowed: false,
          reason: "Add at least one document and confirm its type before collecting.",
        };
      }
      return { allowed: true, reason: "At least one typed document is present." };
    }

    case "extracting": {
      const waiting = activeDocuments(context).filter(
        (document) => document.processing_status === "uploaded" || document.processing_status === "failed",
      );
      const reading = activeDocuments(context).filter(
        (document) => document.processing_status === "reading",
      );
      if (activeDocuments(context).length === 0) {
        return { allowed: false, reason: "Add a document before the pack can be read." };
      }
      if (reading.length > 0) {
        return { allowed: false, reason: "A document is still being read." };
      }
      // Reading starts at upload, so by this point the pack may already be read.
      if (waiting.length === 0) {
        return { allowed: true, reason: "The pack has already been read." };
      }
      return { allowed: true, reason: `${waiting.length} document(s) are waiting to be read.` };
    }

    case "under_review": {
      const unconfirmed = activeDocuments(context).filter(
        (document) => document.doc_type_confirmed === false,
      );
      if (unconfirmed.length > 0) {
        return {
          allowed: false,
          reason: "Confirm the type of every document before review.",
        };
      }
      return { allowed: true, reason: "Every document type is confirmed." };
    }

    case "issues_open": {
      const open = context.issues.filter(
        (issue) => issue.status !== "resolved" && issue.status !== "overridden",
      );
      if (open.length === 0) {
        return { allowed: false, reason: "There are no open issues to work on." };
      }
      return { allowed: true, reason: `${open.length} issue(s) are open.` };
    }

    case "ready_for_approval": {
      const checklist = checklistComplete(context);
      if (!checklist.complete) {
        return {
          allowed: false,
          reason: `Checklist is incomplete: ${checklist.missing.join(", ")}.`,
        };
      }
      const evaluation = gatesPass(context);
      if (!evaluation.passed) {
        const failed = evaluation.gates
          .filter((gate) => gate.status === "fail")
          .map((gate) => gate.reason)
          .join(" ");
        return { allowed: false, reason: `Readiness gates failed: ${failed}` };
      }
      return { allowed: true, reason: "Checklist is complete and every gate passes." };
    }

    case "approved": {
      if (!context.approverId) {
        return { allowed: false, reason: "A named approver is required." };
      }
      const evaluation = gatesPass(context);
      if (!evaluation.passed) {
        const failed = evaluation.gates
          .filter((gate) => gate.status === "fail")
          .map((gate) => gate.reason)
          .join(" ");
        return { allowed: false, reason: `Readiness gates failed: ${failed}` };
      }
      return { allowed: true, reason: "A named approver approved a pack that passes every gate." };
    }

    case "handed_off": {
      if (!context.handoffLinkId) {
        return { allowed: false, reason: "Create a hand-off link before marking the pack handed off." };
      }
      return { allowed: true, reason: "A hand-off link exists." };
    }

    case "closed":
      return { allowed: true, reason: "A handed-off pack can be closed." };

    default:
      return { allowed: false, reason: "Unknown transition." };
  }
}

/**
 * A new document version always returns the shipment to review and
 * invalidates the approvals that came before it.
 */
export function statusAfterNewDocumentVersion(current: ShipmentStatus): ShipmentStatus {
  if (current === "closed") return "under_review";
  return "under_review";
}

export function approvalsInvalidatedByNewVersion(current: ShipmentStatus): boolean {
  return current === "approved" || current === "handed_off" || current === "ready_for_approval";
}

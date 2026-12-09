import { can } from "../auth/permissions";

export const REQUIRED_DOCUMENTS = [
  "invoice",
  "packing_list",
  "bill_of_lading",
] as const;

export const CRITICAL_FACTS = [
  "invoice_number",
  "quantity",
  "package_count",
  "net_weight_kg",
  "gross_weight_kg",
  "currency",
  "total_value",
] as const;

export interface GateDocument {
  id?: string;
  doc_type: string;
  superseded?: boolean;
}

export interface GateClaim {
  id?: string;
  document_id?: string;
  fact: string;
  status: string;
  value?: unknown;
}

export interface GateIssue {
  id?: string;
  severity: string;
  status: string;
  waiver_reason?: string | null;
  explanation?: string | null;
}

export interface GateShipmentInput {
  documents: GateDocument[];
  claims: GateClaim[];
  issues: GateIssue[];
  requiredDocuments?: readonly string[];
}

export interface GateResult {
  id:
    | "required_documents_present"
    | "no_disputed_or_unconfirmed_critical_claims"
    | "no_open_critical_issues";
  status: "pass" | "fail";
  reason: string;
}

export interface GateEvaluation {
  passed: boolean;
  gates: GateResult[];
}

function normaliseDocType(docType: string): string {
  const lower = docType.trim().toLowerCase();
  if (lower === "commercial_invoice") return "invoice";
  return lower;
}

export function evaluateGates(shipment: GateShipmentInput): GateEvaluation {
  const required = (shipment.requiredDocuments ?? REQUIRED_DOCUMENTS).map(normaliseDocType);
  const activeDocs = shipment.documents.filter((doc) => !doc.superseded);
  const presentDocTypes = new Set(activeDocs.map((doc) => normaliseDocType(doc.doc_type)));

  const missingDocs = required.filter((docType) => !presentDocTypes.has(docType));
  const docsGate: GateResult =
    missingDocs.length === 0
      ? {
          id: "required_documents_present",
          status: "pass",
          reason: "All required documents are present.",
        }
      : {
          id: "required_documents_present",
          status: "fail",
          reason: `Missing required documents: ${missingDocs.join(", ")}.`,
        };

  const activeDocIds = new Set(activeDocs.map((doc) => doc.id).filter(Boolean));
  const criticalFactSet = new Set<string>(CRITICAL_FACTS);
  const criticalClaims = shipment.claims.filter((claim) => {
    if (!criticalFactSet.has(claim.fact)) return false;
    if (activeDocIds.size > 0 && claim.document_id && !activeDocIds.has(claim.document_id)) {
      return false;
    }
    return true;
  });

  const disputedFacts = new Set<string>();
  const factsPresent = new Set<string>();
  const confirmedFacts = new Set<string>();

  for (const claim of criticalClaims) {
    factsPresent.add(claim.fact);
    if (claim.status === "disputed") {
      disputedFacts.add(claim.fact);
    }
    if (claim.status === "confirmed" || claim.status === "corrected") {
      confirmedFacts.add(claim.fact);
    }
  }

  const unconfirmedFacts = [...factsPresent].filter(
    (fact) => !confirmedFacts.has(fact) && !disputedFacts.has(fact),
  );

  let claimsGate: GateResult;
  if (disputedFacts.size > 0) {
    claimsGate = {
      id: "no_disputed_or_unconfirmed_critical_claims",
      status: "fail",
      reason: `Disputed critical claims: ${[...disputedFacts].join(", ")}.`,
    };
  } else if (unconfirmedFacts.length > 0) {
    claimsGate = {
      id: "no_disputed_or_unconfirmed_critical_claims",
      status: "fail",
      reason: `Unconfirmed critical claims: ${unconfirmedFacts.join(", ")}.`,
    };
  } else {
    claimsGate = {
      id: "no_disputed_or_unconfirmed_critical_claims",
      status: "pass",
      reason: "All critical claims are confirmed with no disputes.",
    };
  }

  const blockingIssues = shipment.issues.filter((issue) => {
    if (issue.severity !== "critical") return false;
    if (issue.status === "resolved") return false;
    if (issue.status === "overridden") {
      const writtenReason = (issue.waiver_reason ?? "").trim();
      return writtenReason.length === 0;
    }
    return true;
  });

  const issuesGate: GateResult =
    blockingIssues.length === 0
      ? {
          id: "no_open_critical_issues",
          status: "pass",
          reason: "No open critical issues.",
        }
      : {
          id: "no_open_critical_issues",
          status: "fail",
          reason: `${blockingIssues.length} critical issue(s) remain open, or are overridden without a written reason.`,
        };

  const gates = [docsGate, claimsGate, issuesGate];
  return {
    passed: gates.every((gate) => gate.status === "pass"),
    gates,
  };
}

export function canApprove(
  role: string | null | undefined,
  evaluation: GateEvaluation,
): { allowed: boolean; reason: string } {
  if (!can(role, "shipment.approve")) {
    return {
      allowed: false,
      reason: "Only a user with the owner role can approve a shipment.",
    };
  }

  if (!evaluation.passed) {
    const failed = evaluation.gates
      .filter((gate) => gate.status === "fail")
      .map((gate) => gate.reason)
      .join(" ");
    return {
      allowed: false,
      reason: `Readiness gates failed: ${failed}`,
    };
  }

  return {
    allowed: true,
    reason: "All readiness gates passed and the user has the owner role.",
  };
}

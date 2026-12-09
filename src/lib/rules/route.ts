import {
  normaliseRef,
  normaliseName,
  parseDate,
  parseMoney,
  parseQuantity,
  parseWeight,
} from "./normalise";

export type CheckStatus = "pass" | "fail" | "na" | "waived";
export type IssueSeverity = "critical" | "warning" | "info";

export interface RoutingCheck {
  rule?: string;
  ruleId?: string;
  id?: string;
  fact?: string;
  facts?: string[];
  status: CheckStatus;
  severity: IssueSeverity;
  valuesCompared?: unknown;
  evidence?: unknown[];
}

export interface RoutingClaim {
  fact: string;
  document_id?: string;
  document_type?: string;
  value: unknown;
  unit?: string | null;
  page?: number | null;
  status?: string;
}

export interface RoutedIssue {
  id: string;
  facts: string[];
  ruleIds: string[];
  severity: IssueSeverity;
  checks: RoutingCheck[];
  canonicalFact?: string;
  canonicalClaim?: RoutingClaim;
}

export interface SuggestedFix {
  suggested_fix_document: string | null;
  confidence: "high" | "low" | "none";
  message: string;
}

export interface DiscrepancyRecord {
  rule: string;
  severity: IssueSeverity;
  canonical: {
    doc: string | null;
    value: unknown;
    page: number | null;
  };
  conflicts: Array<{ doc: string; value: unknown; page: number | null }>;
  suggested_fix: string;
  suggested_fix_document: string | null;
  confidence: "high" | "low" | "none";
}

const DOCUMENT_RANK = [
  "shipment_profile",
  "purchase_order",
  "commercial_invoice",
  "invoice",
  "packing_list",
  "bill_of_lading",
];

function documentLabel(claim: RoutingClaim): string {
  // Show the document type, not the UUID. The id is only a fallback.
  return claim.document_type ?? claim.document_id ?? "unknown_document";
}

function normaliseClaimValue(claim: RoutingClaim): string {
  const fact = claim.fact;
  const value = claim.value;
  const unit = claim.unit;

  if (fact === "invoice_number" || fact === "currency" || fact === "incoterm") {
    return normaliseRef(value);
  }
  if (fact === "buyer_name" || fact === "exporter_name") {
    return normaliseName(value);
  }
  if (fact === "net_weight_kg" || fact === "gross_weight_kg") {
    return (parseWeight(value, unit)?.kg ?? "").toString();
  }
  if (fact === "quantity" || fact === "package_count") {
    return (parseQuantity(value, unit)?.value ?? "").toString();
  }
  if (fact === "total_value") {
    const money = parseMoney(value, unit);
    return money ? `${money.currency ?? ""}:${money.amount.toFixed(2)}` : "";
  }
  if (fact === "invoice_date" || fact === "ship_date") {
    return parseDate(value).iso ?? "";
  }
  return JSON.stringify(value) ?? String(value);
}

function ruleId(check: RoutingCheck): string {
  return check.ruleId ?? check.rule ?? check.id ?? "unknown_rule";
}

export function groupIssues(checks: RoutingCheck[]): RoutedIssue[] {
  const failed = checks.filter((check) => check.status === "fail");
  if (failed.length === 0) return [];

  const parent = failed.map((_, index) => index);

  const find = (index: number): number => {
    if (parent[index] !== index) parent[index] = find(parent[index]);
    return parent[index];
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  const factsFor = (check: RoutingCheck): string[] => {
    const facts = check.facts?.length
      ? check.facts
      : check.fact
        ? [check.fact]
        : [];
    return [...new Set(facts.filter(Boolean))];
  };

  for (let i = 0; i < failed.length; i += 1) {
    for (let j = i + 1; j < failed.length; j += 1) {
      const iFacts = factsFor(failed[i]);
      const jFacts = factsFor(failed[j]);
      if (iFacts.some((fact) => jFacts.includes(fact))) union(i, j);
    }
  }

  const groups = new Map<number, RoutingCheck[]>();
  for (let i = 0; i < failed.length; i += 1) {
    const root = find(i);
    const group = groups.get(root) ?? [];
    group.push(failed[i]);
    groups.set(root, group);
  }

  return [...groups.values()].map((group, index) => {
    const facts = [...new Set(group.flatMap(factsFor))];
    const ruleIds = [...new Set(group.map(ruleId))];
    const severity = group.some((check) => check.severity === "critical")
      ? "critical"
      : group.some((check) => check.severity === "warning")
        ? "warning"
        : "info";

    return {
      id: `issue-${index + 1}-${ruleIds.join("-")}`,
      facts,
      ruleIds,
      severity,
      checks: group,
      canonicalFact: facts[0],
    };
  });
}

function rankClaim(claim: RoutingClaim): number {
  const typeRank = claim.document_type ? DOCUMENT_RANK.indexOf(claim.document_type) : -1;
  if (typeRank !== -1) return typeRank;
  if (claim.document_id) return DOCUMENT_RANK.indexOf(claim.document_id);
  return Number.MAX_SAFE_INTEGER;
}

function canonicalClaimFor(issue: RoutedIssue, claims: RoutingClaim[]): RoutingClaim | null {
  if (issue.canonicalClaim) return issue.canonicalClaim;
  const fact = issue.canonicalFact;
  if (!fact) return null;
  const factClaims = claims.filter((claim) => claim.fact === fact);
  if (factClaims.length === 0) return null;

  const corrected = factClaims.find((claim) => claim.status === "corrected");
  if (corrected) return corrected;
  const confirmed = factClaims.find((claim) => claim.status === "confirmed");
  if (confirmed) return confirmed;

  return [...factClaims].sort((a, b) => rankClaim(a) - rankClaim(b))[0];
}

export function suggestFix(issue: RoutedIssue, claims: RoutingClaim[]): SuggestedFix {
  const canonical = canonicalClaimFor(issue, claims);
  const fact = issue.canonicalFact ?? canonical?.fact;
  if (!canonical || !fact) {
    return {
      suggested_fix_document: null,
      confidence: "none",
      message: "ask buyer or forwarder",
    };
  }

  const factClaims = claims.filter((claim) => claim.fact === fact);
  const documentClaims = new Map<string, RoutingClaim>();
  for (const claim of factClaims) {
    const doc = documentLabel(claim);
    if (!documentClaims.has(doc)) documentClaims.set(doc, claim);
  }

  const canonicalValue = normaliseClaimValue(canonical);
  const canonicalDocument = documentLabel(canonical);
  const documentValues = [...documentClaims.values()].map(normaliseClaimValue);
  const canonicalCount = documentValues.filter((value) => value === canonicalValue).length;
  const counts = new Map<string, number>();
  for (const value of documentValues) counts.set(value, (counts.get(value) ?? 0) + 1);
  const majorityEntry = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];

  if (
    documentClaims.size >= 2
    && canonicalCount === 1
    && majorityEntry
    && majorityEntry[1] > documentClaims.size / 2
    && majorityEntry[0] !== canonicalValue
  ) {
    return {
      suggested_fix_document: canonicalDocument,
      confidence: "low",
      message: `review ${canonicalDocument}`,
    };
  }

  const disagreements = [...documentClaims.entries()].filter(([, claim]) =>
    normaliseClaimValue(claim) !== canonicalValue,
  );

  if (disagreements.length > 0 && documentClaims.size >= 2) {
    const otherValues = [...documentClaims.values()].map(normaliseClaimValue);
    const uniqueValues = new Set(otherValues);

    if (disagreements.length === 1) {
      const [document] = disagreements[0];
      const canonicalDocument = documentLabel(canonical);
      if (document === canonicalDocument) {
        return {
          suggested_fix_document: canonicalDocument,
          confidence: "low",
          message: `review ${canonicalDocument}`,
        };
      }
      return {
        suggested_fix_document: document,
        confidence: "high",
        message: document,
      };
    }

    if (uniqueValues.size <= 1) {
      return {
        suggested_fix_document: null,
        confidence: "none",
        message: "ask buyer or forwarder",
      };
    }
  }

  const majorityCount = Math.max(0, ...counts.values());
  if (majorityCount > documentClaims.size / 2) {
    const majorityValue = [...counts.entries()].find(([, count]) => count === majorityCount)?.[0];
    const dissent = [...documentClaims.entries()].find(([, claim]) =>
      normaliseClaimValue(claim) !== majorityValue,
    );
    if (dissent) {
      return {
        suggested_fix_document: dissent[0],
        confidence: "high",
        message: dissent[0],
      };
    }
  }

  return {
    suggested_fix_document: null,
    confidence: "none",
    message: "ask buyer or forwarder",
  };
}

export function createDiscrepancyRecord(
  issue: RoutedIssue,
  claims: RoutingClaim[],
): DiscrepancyRecord {
  const canonical = canonicalClaimFor(issue, claims);
  const fact = issue.canonicalFact ?? canonical?.fact;
  const factClaims = fact ? claims.filter((claim) => claim.fact === fact) : [];
  const canonicalValue = canonical ? canonical.value : null;

  const conflicts = canonical
    ? factClaims
        .filter((claim) => documentLabel(claim) !== documentLabel(canonical))
        .filter((claim) => normaliseClaimValue(claim) !== normaliseClaimValue(canonical))
        .map((claim) => ({
          doc: documentLabel(claim),
          value: claim.value,
          page: claim.page ?? null,
        }))
    : [];

  const suggested = suggestFix(issue, claims);

  return {
    rule: issue.ruleIds.join("+"),
    severity: issue.severity,
    canonical: {
      doc: canonical ? documentLabel(canonical) : null,
      value: canonicalValue,
      page: canonical?.page ?? null,
    },
    conflicts,
    suggested_fix: suggested.message,
    suggested_fix_document: suggested.suggested_fix_document,
    confidence: suggested.confidence,
  };
}

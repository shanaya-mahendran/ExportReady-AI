import {
  normaliseName,
  normaliseRef,
  parseDate,
  parseMoney,
  parseQuantity,
  parseWeight,
} from "../rules/normalise";

export type ClaimPath = "A" | "B" | "M";
export type ClaimStatus = "proposed" | "agreed" | "disputed" | "confirmed" | "corrected";

export interface LedgerClaim {
  id?: string;
  organisation_id?: string;
  shipment_id?: string;
  document_id?: string;
  document_type?: string;
  fact: string;
  raw_text: string | null;
  value: unknown;
  unit: string | null;
  page: number | null;
  snippet: string | null;
  confidence: number | null;
  path: ClaimPath;
  model_id: string | null;
  status: ClaimStatus;
  confirmed_by?: string | null;
  singleReader?: boolean;
}

export interface CanonicalValueResult {
  value: unknown;
  unit: string | null;
  claim: LedgerClaim | null;
  reason: "confirmed" | "corrected" | "agreed" | "proposed" | "disputed" | "missing";
}

function normaliseForComparison(fact: string, value: unknown, unit: string | null): string {
  if (value === null || value === undefined) return "__NULL__";

  switch (fact) {
    case "invoice_number":
    case "currency":
    case "incoterm":
      return normaliseRef(value);
    case "buyer_name":
    case "exporter_name":
      return normaliseName(value);
    case "net_weight_kg":
    case "gross_weight_kg": {
      const w = parseWeight(value, unit);
      return w ? `KG:${w.kg.toFixed(3)}` : normaliseRef(value);
    }
    case "quantity":
    case "package_count": {
      const q = parseQuantity(value, unit);
      return q ? `NUM:${q.value}` : normaliseRef(value);
    }
    case "total_value": {
      const m = parseMoney(value, unit);
      return m ? `MONEY:${m.currency ?? ""}:${m.amount.toFixed(2)}` : normaliseRef(value);
    }
    case "invoice_date":
    case "ship_date": {
      const d = parseDate(value);
      return d.iso ? `DATE:${d.iso}` : normaliseRef(value);
    }
    default:
      if (typeof value === "object") {
        return JSON.stringify(value);
      }
      return String(value).trim().toLowerCase().replace(/\s+/g, " ");
  }
}

export function claimsAgree(a: LedgerClaim, b: LedgerClaim): boolean {
  const normA = normaliseForComparison(a.fact, a.value, a.unit);
  const normB = normaliseForComparison(b.fact, b.value, b.unit);
  return normA === normB;
}

function claimKey(claim: LedgerClaim): string {
  return `${claim.document_id ?? ""}::${claim.fact}`;
}

export function mergeClaims(
  claimsA: LedgerClaim[],
  claimsB: LedgerClaim[],
): LedgerClaim[] {
  const mapA = new Map<string, LedgerClaim>();
  const mapB = new Map<string, LedgerClaim>();

  for (const claim of claimsA) {
    mapA.set(claimKey(claim), claim);
  }
  for (const claim of claimsB) {
    mapB.set(claimKey(claim), claim);
  }

  const allKeys = new Set<string>([...mapA.keys(), ...mapB.keys()]);
  const merged: LedgerClaim[] = [];

  for (const key of allKeys) {
    const a = mapA.get(key);
    const b = mapB.get(key);

    if (a && b) {
      const status: ClaimStatus = claimsAgree(a, b) ? "agreed" : "disputed";
      merged.push({ ...a, status, singleReader: false });
      merged.push({ ...b, status, singleReader: false });
    } else if (a) {
      merged.push({ ...a, status: "proposed", singleReader: true });
    } else if (b) {
      merged.push({ ...b, status: "proposed", singleReader: true });
    }
  }

  return merged;
}

function getDocumentRank(claim: LedgerClaim, documentRanking: string[]): number {
  const byType = claim.document_type ? documentRanking.indexOf(claim.document_type) : -1;
  if (byType !== -1) return byType;
  const byId = claim.document_id ? documentRanking.indexOf(claim.document_id) : -1;
  if (byId !== -1) return byId;
  return Number.MAX_SAFE_INTEGER;
}

export function canonicalValue(
  fact: string,
  claims: LedgerClaim[],
  documentRanking: string[],
): CanonicalValueResult {
  const factClaims = claims.filter((c) => c.fact === fact);
  if (factClaims.length === 0) {
    return { value: null, unit: null, claim: null, reason: "missing" };
  }

  // 1. Person-confirmed or corrected claim always wins
  const corrected = factClaims.find((c) => c.status === "corrected");
  if (corrected) {
    return {
      value: corrected.value,
      unit: corrected.unit,
      claim: corrected,
      reason: "corrected",
    };
  }

  const confirmed = factClaims.find((c) => c.status === "confirmed");
  if (confirmed) {
    return {
      value: confirmed.value,
      unit: confirmed.unit,
      claim: confirmed,
      reason: "confirmed",
    };
  }

  // 2. Otherwise pick the highest-ranked document
  const sorted = [...factClaims].sort(
    (a, b) => getDocumentRank(a, documentRanking) - getDocumentRank(b, documentRanking),
  );
  const topRank = getDocumentRank(sorted[0], documentRanking);
  const topDocId = sorted[0].document_id ?? sorted[0].document_type ?? "";
  const topDocClaims = sorted.filter(
    (c) =>
      getDocumentRank(c, documentRanking) === topRank &&
      (c.document_id ?? c.document_type ?? "") === topDocId,
  );

  // If the highest-ranked document's claim is disputed, return null with reason 'disputed'
  if (topDocClaims.some((c) => c.status === "disputed")) {
    return { value: null, unit: null, claim: null, reason: "disputed" };
  }

  const agreed = topDocClaims.find((c) => c.status === "agreed");
  if (agreed) {
    return {
      value: agreed.value,
      unit: agreed.unit,
      claim: agreed,
      reason: "agreed",
    };
  }

  const proposed = topDocClaims.find((c) => c.status === "proposed");
  if (proposed) {
    return {
      value: proposed.value,
      unit: proposed.unit,
      claim: proposed,
      reason: "proposed",
    };
  }

  return { value: null, unit: null, claim: null, reason: "missing" };
}

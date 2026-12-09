import tolerances from "../../../config/tolerances.json";
import {
  nameSimilarity,
  normaliseName,
  normaliseRef,
  parseAmountWords,
  parseDate,
  parseMoney,
  parseQuantity,
  parseWeight,
} from "./normalise";

export type RuleStatus = "pass" | "fail" | "na" | "waived";
export type RuleSeverity = "critical" | "warning" | "info";

export interface RuleClaim {
  fact: string;
  document_id?: string;
  document_type?: string;
  value: unknown;
  unit?: string | null;
  page?: number | null;
  status?: string;
}

export interface RuleContext {
  canonicalValues: Record<string, unknown>;
  claims: RuleClaim[];
  requiredDocuments?: string[];
  presentDocuments?: string[];
}

export interface RuleResult {
  status: RuleStatus;
  severity: RuleSeverity;
  valuesCompared: unknown;
  evidence: unknown[];
}

export interface Rule {
  id: string;
  facts: string[];
  severity: RuleSeverity;
  comparator: (context: RuleContext) => RuleResult;
}

function result(status: RuleStatus, severity: RuleSeverity, valuesCompared: unknown, evidence: unknown[] = []): RuleResult {
  return { status, severity, valuesCompared, evidence };
}

function claimsFor(context: RuleContext, fact: string): RuleClaim[] {
  return context.claims.filter((claim) => claim.fact === fact);
}

function uniqueNormalisedValues(context: RuleContext, fact: string, normaliser: (claim: RuleClaim) => string | null): string[] {
  const canonical = context.canonicalValues[fact];
  const values = new Set<string>();
  if (canonical !== null && canonical !== undefined) {
    const asClaim: RuleClaim = { fact, value: canonical, unit: null };
    const normalised = normaliser(asClaim);
    if (normalised !== null) values.add(normalised);
  }
  for (const claim of claimsFor(context, fact)) {
    const normalised = normaliser(claim);
    if (normalised !== null) values.add(normalised);
  }
  return [...values];
}

const rules: Rule[] = [
  {
    id: "invoice_number_match",
    facts: ["invoice_number"],
    severity: "critical",
    comparator: (context) => {
      const canonical = context.canonicalValues.invoice_number;
      if (canonical === null || canonical === undefined) return result("na", "critical", { canonical: null });
      const normalised = uniqueNormalisedValues(context, "invoice_number", (claim) => normaliseRef(claim.value));
      return result(normalised.length === 1 ? "pass" : "fail", "critical", {
        canonical,
        observed: normalised,
      });
    },
  },
  {
    id: "quantity_match",
    facts: ["quantity", "quantity_unit"],
    severity: "critical",
    comparator: (context) => {
      const canonical = context.canonicalValues.quantity;
      if (canonical === null || canonical === undefined) return result("na", "critical", { canonical: null });
      const canonicalQuantity = parseQuantity(canonical, context.canonicalValues.quantity_unit as string | null);
      if (!canonicalQuantity) return result("na", "critical", { canonical });
      const observed = claimsFor(context, "quantity").map((claim) => parseQuantity(claim.value, claim.unit)).filter((item): item is { value: number; unit: string | null } => item !== null);
      const units = observed.map((item) => item.unit).filter((unit): unit is string => Boolean(unit));
      const uniqueUnits = [...new Set(units.map((unit) => unit.toLowerCase()))];
      const canonicalUnit = canonicalQuantity.unit?.toLowerCase();
      const conflict = uniqueUnits.length > 1 || (canonicalUnit !== null && canonicalUnit !== undefined && units.some((unit) => unit !== canonicalUnit));
      const mismatch = observed.some((item) => item.value !== canonicalQuantity.value);
      return result(conflict || mismatch ? "fail" : "pass", "critical", { canonical: canonicalQuantity, observed });
    },
  },
  {
    id: "package_count_match",
    facts: ["package_count"],
    severity: "critical",
    comparator: (context) => {
      const canonical = context.canonicalValues.package_count;
      if (canonical === null || canonical === undefined) return result("na", "critical", { canonical: null });
      const c = parseQuantity(canonical);
      const observed = claimsFor(context, "package_count").map((claim) => parseQuantity(claim.value)).filter((item): item is { value: number; unit: string | null } => item !== null);
      const mismatch = observed.some((item) => item.value !== c?.value);
      return result(mismatch ? "fail" : "pass", "critical", { canonical: c, observed });
    },
  },
  {
    id: "net_weight_match",
    facts: ["net_weight_kg"],
    severity: "critical",
    comparator: (context) => {
      const canonical = context.canonicalValues.net_weight_kg;
      if (canonical === null || canonical === undefined) return result("na", "critical", { canonical: null });
      const canonicalClaim = claimsFor(context, "net_weight_kg").find((claim) => claim.status === "confirmed" || claim.status === "corrected") ??
        { fact: "net_weight_kg", value: canonical, unit: context.canonicalValues.quantity_unit as string | null };
      const canonicalWeight = parseWeight(canonicalClaim.value, canonicalClaim.unit);
      const observed = claimsFor(context, "net_weight_kg").map((claim) => parseWeight(claim.value, claim.unit)).filter((item): item is { kg: number; originalUnit: string | null } => item !== null);
      const mismatch = canonicalWeight !== null && observed.some((item) => Math.abs(item.kg - canonicalWeight.kg) > tolerances.weight_kg);
      return result(mismatch ? "fail" : "pass", "critical", { canonicalKg: canonicalWeight?.kg, observedKg: observed.map((item) => item.kg), toleranceKg: tolerances.weight_kg });
    },
  },
  {
    id: "gross_gte_net",
    facts: ["gross_weight_kg", "net_weight_kg"],
    severity: "critical",
    comparator: (context) => {
      const grossClaim = claimsFor(context, "gross_weight_kg")[0];
      const netClaim = claimsFor(context, "net_weight_kg")[0];
      const gross = context.canonicalValues.gross_weight_kg !== null && context.canonicalValues.gross_weight_kg !== undefined
        ? parseWeight(context.canonicalValues.gross_weight_kg, "kg")
        : parseWeight(grossClaim?.value, grossClaim?.unit);
      const net = context.canonicalValues.net_weight_kg !== null && context.canonicalValues.net_weight_kg !== undefined
        ? parseWeight(context.canonicalValues.net_weight_kg, "kg")
        : parseWeight(netClaim?.value, netClaim?.unit);
      if (!gross || !net) return result("na", "critical", { gross, net });
      return result(gross.kg >= net.kg ? "pass" : "fail", "critical", { grossKg: gross.kg, netKg: net.kg });
    },
  },
  {
    id: "currency_match",
    facts: ["currency"],
    severity: "critical",
    comparator: (context) => {
      const canonical = context.canonicalValues.currency;
      if (canonical === null || canonical === undefined) return result("na", "critical", { canonical: null });
      const normalised = uniqueNormalisedValues(context, "currency", (claim) => normaliseRef(claim.value));
      return result(normalised.length === 1 ? "pass" : "fail", "critical", { canonical, observed: normalised });
    },
  },
  {
    id: "total_equals_sum_of_lines",
    facts: ["total_value", "line_items", "currency"],
    severity: "critical",
    comparator: (context) => {
      const totalClaim = claimsFor(context, "total_value")[0];
      const total = parseMoney(context.canonicalValues.total_value ?? totalClaim?.value, totalClaim?.unit);
      const lineItems = context.canonicalValues.line_items;
      if (!total || !Array.isArray(lineItems)) return result("na", "critical", { total, lineItems });
      const sum = lineItems.reduce((totalSum, line) => {
        if (!line || typeof line !== "object") return totalSum;
        const lineTotal = parseMoney((line as Record<string, unknown>).line_total);
        return totalSum + (lineTotal?.amount ?? 0);
      }, 0);
      const mismatch = Math.abs(total.amount - sum) > tolerances.money;
      return result(mismatch ? "fail" : "pass", "critical", { total: total.amount, sum, tolerance: tolerances.money });
    },
  },
  {
    id: "party_name_match",
    facts: ["buyer_name", "exporter_name"],
    severity: "warning",
    comparator: (context) => {
      const comparisons = ["buyer_name", "exporter_name"].map((fact) => {
        const canonical = context.canonicalValues[fact];
        const claims = claimsFor(context, fact);
        const observed = claims.map((claim) => nameSimilarity(canonical, claim.value));
        const similarity = observed.length ? Math.min(...observed) : (canonical ? 1 : 0);
        return { fact, canonical, similarity, normalisedCanonical: normaliseName(canonical) };
      });
      const missing = comparisons.filter((item) => item.canonical === null || item.canonical === undefined);
      if (missing.length === 2) return result("na", "warning", { comparisons });
      const similarity = Math.min(...comparisons.filter((item) => item.canonical !== null && item.canonical !== undefined).map((item) => item.similarity));
      if (similarity < 0.5) return result("fail", "critical", { comparisons });
      if (similarity < 1) return result("fail", "warning", { comparisons });
      return result("pass", "warning", { comparisons });
    },
  },
  {
    id: "invoice_date_not_after_ship_date",
    facts: ["invoice_date", "ship_date"],
    severity: "warning",
    comparator: (context) => {
      const invoice = parseDate(context.canonicalValues.invoice_date);
      const ship = parseDate(context.canonicalValues.ship_date);
      if (!invoice.iso || !ship.iso) return result("na", "warning", { invoice, ship });
      if (invoice.iso > ship.iso) return result("fail", "warning", { invoice, ship });
      return result("pass", "warning", { invoice, ship, ambiguous: invoice.ambiguous || ship.ambiguous });
    },
  },
  {
    id: "shipper_consignee_match",
    facts: ["shipper_name", "consignee_name", "exporter_name", "buyer_name", "notify_party_name"],
    severity: "critical",
    comparator: (context) => {
      const exporter = context.canonicalValues.exporter_name;
      const buyer = context.canonicalValues.buyer_name;
      const shippers = claimsFor(context, "shipper_name");
      const consignees = claimsFor(context, "consignee_name");
      const notifyParties = claimsFor(context, "notify_party_name");

      if (shippers.length === 0 && consignees.length === 0) {
        return result("na", "critical", { shippers: 0, consignees: 0 });
      }

      const shipperChecks = exporter === null || exporter === undefined
        ? []
        : shippers.map((claim) => ({
            fact: "shipper_name",
            value: claim.value,
            similarity: nameSimilarity(exporter, claim.value),
          }));

      const consigneeChecks = consignees.map((claim) => {
        const toBuyer = buyer === null || buyer === undefined ? null : nameSimilarity(buyer, claim.value);
        const toNotify = notifyParties.length === 0
          ? null
          : Math.max(...notifyParties.map((party) => nameSimilarity(party.value, claim.value)));
        const candidates = [toBuyer, toNotify].filter((value): value is number => value !== null);
        return {
          fact: "consignee_name",
          value: claim.value,
          similarity: candidates.length ? Math.max(...candidates) : null,
          matchedNotifyParty: toNotify !== null && (toBuyer === null || toNotify > toBuyer),
        };
      });

      const checked = [...shipperChecks, ...consigneeChecks].filter(
        (item) => item.similarity !== null,
      );
      if (checked.length === 0) {
        return result("na", "critical", { shipperChecks, consigneeChecks });
      }

      const worst = Math.min(...checked.map((item) => item.similarity as number));
      return result(worst >= 0.85 ? "pass" : "fail", "critical", {
        shipperChecks,
        consigneeChecks,
        worstSimilarity: worst,
      });
    },
  },
  {
    id: "amount_words_match",
    facts: ["total_value", "total_value_words"],
    severity: "critical",
    comparator: (context) => {
      const totalClaim = claimsFor(context, "total_value")[0];
      const total = parseMoney(context.canonicalValues.total_value ?? totalClaim?.value, totalClaim?.unit);
      const wordsClaim = claimsFor(context, "total_value_words")[0];
      const words = parseAmountWords(wordsClaim?.value);
      if (!total || words === null) return result("na", "critical", { total, words });
      const mismatch = Math.abs(total.amount - words) > tolerances.money;
      return result(mismatch ? "fail" : "pass", "critical", {
        figures: total.amount,
        words,
        tolerance: tolerances.money,
      });
    },
  },
  {
    id: "hs_code_consistent",
    facts: ["hs_code"],
    severity: "warning",
    comparator: (context) => {
      const observed = uniqueNormalisedValues(context, "hs_code", (claim) => normaliseRef(claim.value));
      if (observed.length === 0) {
        return result("na", "warning", { observed, verified: false });
      }
      return result(observed.length === 1 ? "pass" : "fail", "warning", {
        observed,
        verified: false,
        note: "HS codes are unverified until a Customs House Agent confirms them.",
      });
    },
  },
  {
    id: "product_description_match",
    facts: ["product_description"],
    severity: "warning",
    comparator: (context) => {
      const values = uniqueNormalisedValues(context, "product_description", (claim) =>
        typeof claim.value === "string"
          ? claim.value
              .toLowerCase()
              .replace(/[^a-z0-9 ]+/g, " ")
              .replace(/\s+/g, " ")
              .trim()
          : null,
      ).filter((value) => value.length > 0);
      if (values.length < 2) return result("na", "warning", { values });

      const tokens = values.map(
        (value) => new Set(value.split(" ").filter((token) => token.length > 2)),
      );
      let worst = 1;
      for (let left = 0; left < tokens.length; left += 1) {
        for (let right = left + 1; right < tokens.length; right += 1) {
          const shared = [...tokens[left]].filter((token) => tokens[right].has(token)).length;
          const union = new Set([...tokens[left], ...tokens[right]]).size;
          worst = Math.min(worst, union === 0 ? 1 : shared / union);
        }
      }
      return result(worst >= 0.5 ? "pass" : "fail", "warning", { values, overlap: worst });
    },
  },
  {
    id: "incoterm_match",
    facts: ["incoterm"],
    severity: "warning",
    comparator: (context) => {
      const observed = uniqueNormalisedValues(context, "incoterm", (claim) =>
        typeof claim.value === "string" ? claim.value.trim().toUpperCase() : null,
      );
      if (observed.length === 0) return result("na", "warning", { observed });
      return result(observed.length === 1 ? "pass" : "fail", "warning", { observed });
    },
  },
  {
    id: "transport_mode_match",
    facts: ["transport_mode"],
    severity: "warning",
    comparator: (context) => {
      const observed = uniqueNormalisedValues(context, "transport_mode", (claim) =>
        typeof claim.value === "string" ? claim.value.trim().toLowerCase() : null,
      );
      if (observed.length === 0) return result("na", "warning", { observed });
      return result(observed.length === 1 ? "pass" : "fail", "warning", { observed });
    },
  },
  {
    id: "required_documents_present",
    facts: ["documents"],
    severity: "critical",
    comparator: (context) => {
      const normaliseDocType = (name: string) => {
        const lower = name.trim().toLowerCase();
        return lower === "commercial_invoice" ? "invoice" : lower;
      };
      const required = (context.requiredDocuments ?? ["invoice", "packing_list", "bill_of_lading"]).map(normaliseDocType);
      const present = new Set((context.presentDocuments ?? []).map(normaliseDocType));
      const missing = required.filter((document) => !present.has(document));
      return result(missing.length === 0 ? "pass" : "fail", "critical", { required, present: [...present], missing });
    },
  },
];

export const exportRules: readonly Rule[] = rules;

export function runExportRules(context: RuleContext): Array<RuleResult & { ruleId: string }> {
  return rules.map((rule) => ({ ruleId: rule.id, ...rule.comparator(context) }));
}

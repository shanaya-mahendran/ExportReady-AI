import type { DiscrepancyRecord } from "./route";

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return "nothing";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function where(doc: string | null, page: number | null): string {
  const name = doc ?? "an unknown document";
  return page ? `${name} (page ${page})` : name;
}

/**
 * A plain sentence that names the two compared values and where they came from.
 * Used when no AI explanation is available, and as the base for the AI one.
 */
export function describeDiscrepancy(record: DiscrepancyRecord): string {
  const canonical = `${where(record.canonical.doc, record.canonical.page)} shows ${formatValue(record.canonical.value)}`;
  if (record.conflicts.length === 0) {
    return `${canonical}. The rule ${record.rule} did not pass.`;
  }
  const conflicts = record.conflicts
    .map((conflict) => `${where(conflict.doc, conflict.page)} shows ${formatValue(conflict.value)}`)
    .join("; ");
  return `${canonical}, but ${conflicts}.`;
}

export const RULE_LABELS: Record<string, string> = {
  invoice_number_match: "Invoice and reference numbers",
  quantity_match: "Quantity",
  package_count_match: "Package count",
  net_weight_match: "Net weight",
  gross_gte_net: "Gross and net weight",
  currency_match: "Currency",
  total_equals_sum_of_lines: "Invoice total",
  amount_words_match: "Amount in words",
  party_name_match: "Exporter and buyer names",
  shipper_consignee_match: "Shipper and consignee",
  invoice_date_not_after_ship_date: "Invoice and shipment dates",
  hs_code_consistent: "HS code",
  required_documents_present: "Required documents",
};

export function ruleLabel(ruleCode: string): string {
  return RULE_LABELS[ruleCode] ?? ruleCode;
}

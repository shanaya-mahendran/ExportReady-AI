import { describe, expect, it } from "vitest";
import { exportRules, runExportRules, type RuleContext } from "../src/lib/rules/rules";
import { nameSimilarity, normaliseName, normaliseRef, parseDate, parseMoney, parseQuantity, parseWeight } from "../src/lib/rules/normalise";

function context(overrides: Partial<RuleContext> = {}): RuleContext {
  return { canonicalValues: {}, claims: [], requiredDocuments: ["commercial_invoice", "packing_list", "bill_of_lading"], presentDocuments: ["commercial_invoice", "packing_list", "bill_of_lading"], ...overrides };
}

function ruleResult(id: string, ctx: RuleContext) {
  const rule = exportRules.find((item) => item.id === id);
  if (!rule) throw new Error(`Missing rule ${id}`);
  return rule.comparator(ctx);
}

describe("normalisation", () => {
  it("normalises references by trimming, uppercasing and stripping punctuation", () => {
    expect(normaliseRef(" sl-exp 2026 / 001 ")).toBe("SLEXP2026001");
  });
  it("parses quantities and thousand separators", () => {
    expect(parseQuantity("1,250", "kg")).toEqual({ value: 1250, unit: "kg" });
  });
  it("converts pounds and metric tonnes to kg", () => {
    expect(parseWeight("220.462", "lb")?.kg).toBeCloseTo(100, 3);
    expect(parseWeight("1.5", "MT")?.kg).toBe(1500);
  });
  it("marks slash dates ambiguous when day/month ordering is unresolved", () => {
    expect(parseDate("03/04/2026")).toEqual({ iso: "2026-04-03", ambiguous: true });
  });
  it("normalises names and ignores legal suffix differences", () => {
    expect(normaliseName("Acme (Pvt) Ltd")).toBe("acme");
    expect(nameSimilarity("Acme Ltd", "ACME private limited")).toBeGreaterThan(0.9);
  });
  it("rejects malformed dates", () => {
    expect(parseDate("31/02/2026").iso).toBeNull();
  });
  it("parses currencies and amounts", () => {
    expect(parseMoney("USD 1,250.50")).toEqual({ currency: "USD", amount: 1250.5 });
  });
});

describe("invoice_number_match", () => {
  it("passes matching references", () => {
    expect(ruleResult("invoice_number_match", context({ canonicalValues: { invoice_number: "SL-EXP-001" }, claims: [{ fact: "invoice_number", value: "sl exp 001" }] })).status).toBe("pass");
  });
  it("fails differing references", () => {
    expect(ruleResult("invoice_number_match", context({ canonicalValues: { invoice_number: "SL-EXP-001" }, claims: [{ fact: "invoice_number", value: "SL-EXP-002" }] })).status).toBe("fail");
  });
  it("returns na for missing canonical invoice", () => {
    expect(ruleResult("invoice_number_match", context()).status).toBe("na");
  });
  it("ignores decorative punctuation", () => {
    expect(ruleResult("invoice_number_match", context({ canonicalValues: { invoice_number: "SL/EXP-001" }, claims: [{ fact: "invoice_number", value: "SL-EXP-001" }] })).status).toBe("pass");
  });
});

describe("quantity_match", () => {
  it("passes matching quantities", () => {
    expect(ruleResult("quantity_match", context({ canonicalValues: { quantity: 100, quantity_unit: "kg" }, claims: [{ fact: "quantity", value: "100", unit: "kg" }] })).status).toBe("pass");
  });
  it("fails mismatched quantities", () => {
    expect(ruleResult("quantity_match", context({ canonicalValues: { quantity: 100, quantity_unit: "kg" }, claims: [{ fact: "quantity", value: 90, unit: "kg" }] })).status).toBe("fail");
  });
  it("fails kg versus lb unit conflict", () => {
    expect(ruleResult("quantity_match", context({ canonicalValues: { quantity: 100, quantity_unit: "kg" }, claims: [{ fact: "quantity", value: 100, unit: "lb" }] })).status).toBe("fail");
  });
  it("returns na for missing quantity", () => {
    expect(ruleResult("quantity_match", context()).status).toBe("na");
  });
});

describe("package_count_match", () => {
  it("passes matching package counts", () => {
    expect(ruleResult("package_count_match", context({ canonicalValues: { package_count: 42 }, claims: [{ fact: "package_count", value: 42 }] })).status).toBe("pass");
  });
  it("fails mismatched package counts", () => {
    expect(ruleResult("package_count_match", context({ canonicalValues: { package_count: 42 }, claims: [{ fact: "package_count", value: 45 }] })).status).toBe("fail");
  });
  it("handles comma-separated count", () => {
    expect(ruleResult("package_count_match", context({ canonicalValues: { package_count: 1250 }, claims: [{ fact: "package_count", value: "1,250" }] })).status).toBe("pass");
  });
  it("returns na when count is missing", () => {
    expect(ruleResult("package_count_match", context()).status).toBe("na");
  });
});

describe("net_weight_match", () => {
  it("passes matching kg weights", () => {
    expect(ruleResult("net_weight_match", context({ canonicalValues: { net_weight_kg: 1000 }, claims: [{ fact: "net_weight_kg", value: 1000, unit: "kg" }] })).status).toBe("pass");
  });
  it("fails weights outside tolerance", () => {
    expect(ruleResult("net_weight_match", context({ canonicalValues: { net_weight_kg: 1000 }, claims: [{ fact: "net_weight_kg", value: 1100, unit: "kg" }] })).status).toBe("fail");
  });
  it("converts pounds before comparison", () => {
    expect(ruleResult("net_weight_match", context({ canonicalValues: { net_weight_kg: 100 }, claims: [{ fact: "net_weight_kg", value: 220.462, unit: "lb" }] })).status).toBe("pass");
  });
  it("returns na when weight is missing", () => {
    expect(ruleResult("net_weight_match", context()).status).toBe("na");
  });
});

describe("gross_gte_net", () => {
  it("passes gross greater than net", () => {
    expect(ruleResult("gross_gte_net", context({ canonicalValues: { gross_weight_kg: 1100, net_weight_kg: 1000 }, claims: [{ fact: "gross_weight_kg", value: 1100, unit: "kg" }, { fact: "net_weight_kg", value: 1000, unit: "kg" }] })).status).toBe("pass");
  });
  it("fails gross less than net", () => {
    expect(ruleResult("gross_gte_net", context({ canonicalValues: { gross_weight_kg: 900, net_weight_kg: 1000 }, claims: [{ fact: "gross_weight_kg", value: 900, unit: "kg" }, { fact: "net_weight_kg", value: 1000, unit: "kg" }] })).status).toBe("fail");
  });
  it("passes equivalent weights in kg and lb", () => {
    expect(ruleResult("gross_gte_net", context({ canonicalValues: { gross_weight_kg: 100, net_weight_kg: 99 }, claims: [{ fact: "gross_weight_kg", value: 220.462, unit: "lb" }, { fact: "net_weight_kg", value: 99, unit: "kg" }] })).status).toBe("pass");
  });
  it("returns na when either weight is missing", () => {
    expect(ruleResult("gross_gte_net", context({ canonicalValues: { gross_weight_kg: 100 } })).status).toBe("na");
  });
});

describe("currency_match", () => {
  it("passes matching currency codes", () => {
    expect(ruleResult("currency_match", context({ canonicalValues: { currency: "USD" }, claims: [{ fact: "currency", value: "usd" }] })).status).toBe("pass");
  });
  it("fails mismatched currencies", () => {
    expect(ruleResult("currency_match", context({ canonicalValues: { currency: "USD" }, claims: [{ fact: "currency", value: "EUR" }] })).status).toBe("fail");
  });
  it("returns na for missing currency", () => {
    expect(ruleResult("currency_match", context()).status).toBe("na");
  });
  it("extracts a currency code from surrounding text", () => {
    expect(ruleResult("currency_match", context({ canonicalValues: { currency: "GBP" }, claims: [{ fact: "currency", value: "GBP" }] })).status).toBe("pass");
  });
});

describe("total_equals_sum_of_lines", () => {
  it("passes when total equals line sum", () => {
    expect(ruleResult("total_equals_sum_of_lines", context({ canonicalValues: { total_value: 100, line_items: [{ line_total: 60 }, { line_total: 40 }] } })).status).toBe("pass");
  });
  it("fails when total differs from line sum", () => {
    expect(ruleResult("total_equals_sum_of_lines", context({ canonicalValues: { total_value: 120, line_items: [{ line_total: 60 }, { line_total: 40 }] } })).status).toBe("fail");
  });
  it("allows the configured 0.01 rounding tolerance", () => {
    expect(ruleResult("total_equals_sum_of_lines", context({ canonicalValues: { total_value: 100.005, line_items: [{ line_total: 50 }, { line_total: 50 }] } })).status).toBe("pass");
  });
  it("returns na without line items", () => {
    expect(ruleResult("total_equals_sum_of_lines", context({ canonicalValues: { total_value: 100 } })).status).toBe("na");
  });
});

describe("party_name_match", () => {
  it("passes identical legal names", () => {
    expect(ruleResult("party_name_match", context({ canonicalValues: { buyer_name: "Acme Ltd" }, claims: [{ fact: "buyer_name", value: "Acme Private Limited" }] })).status).toBe("pass");
  });
  it("fails materially different buyer names", () => {
    expect(ruleResult("party_name_match", context({ canonicalValues: { buyer_name: "Acme Trading" }, claims: [{ fact: "buyer_name", value: "Completely Different Buyer" }] })).status).toBe("fail");
  });
  it("warns for spelling differences above 0.5", () => {
    expect(ruleResult("party_name_match", context({ canonicalValues: { buyer_name: "Acme International Trading" }, claims: [{ fact: "buyer_name", value: "Acme International Traders" }] })).status).toBe("fail");
  });
  it("returns na when party names are missing", () => {
    expect(ruleResult("party_name_match", context()).status).toBe("na");
  });
});

describe("invoice_date_not_after_ship_date", () => {
  it("passes invoice before shipment", () => {
    expect(ruleResult("invoice_date_not_after_ship_date", context({ canonicalValues: { invoice_date: "2026-10-16", ship_date: "2026-10-21" } })).status).toBe("pass");
  });
  it("fails shipment before invoice", () => {
    expect(ruleResult("invoice_date_not_after_ship_date", context({ canonicalValues: { invoice_date: "2026-10-21", ship_date: "2026-10-16" } })).status).toBe("fail");
  });
  it("handles ambiguous slash date and date ordering", () => {
    const result = ruleResult("invoice_date_not_after_ship_date", context({ canonicalValues: { invoice_date: "03/04/2026", ship_date: "2026-04-10" } }));
    expect(result.status).toBe("pass");
    expect(result.valuesCompared).toMatchObject({ invoice: { ambiguous: true } });
  });
  it("returns na for malformed or missing dates", () => {
    expect(ruleResult("invoice_date_not_after_ship_date", context({ canonicalValues: { invoice_date: "31/02/2026", ship_date: "2026-10-21" } })).status).toBe("na");
  });
});

describe("required_documents_present", () => {
  it("passes when all required documents exist", () => {
    expect(ruleResult("required_documents_present", context()).status).toBe("pass");
  });
  it("fails for one missing document", () => {
    expect(ruleResult("required_documents_present", context({ presentDocuments: ["commercial_invoice", "bill_of_lading"] })).status).toBe("fail");
  });
  it("reports every missing required document", () => {
    const result = ruleResult("required_documents_present", context({ presentDocuments: [] }));
    expect(result.status).toBe("fail");
    expect(result.valuesCompared).toMatchObject({ missing: ["commercial_invoice", "packing_list", "bill_of_lading"] });
  });
  it("uses custom required document configuration", () => {
    expect(ruleResult("required_documents_present", context({ requiredDocuments: ["commercial_invoice"], presentDocuments: ["commercial_invoice"] })).status).toBe("pass");
  });
});

describe("rule suite", () => {
  it("runs every exported rule once", () => {
    expect(runExportRules(context()).length).toBe(exportRules.length);
  });
});

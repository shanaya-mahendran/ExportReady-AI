import { describe, expect, it } from "vitest";
import {
  createDiscrepancyRecord,
  groupIssues,
  suggestFix,
  type RoutedIssue,
  type RoutingClaim,
} from "../src/lib/rules/route";

function claim(overrides: Partial<RoutingClaim>): RoutingClaim {
  return {
    fact: "package_count",
    document_id: "invoice",
    document_type: "commercial_invoice",
    value: 40,
    unit: "cartons",
    page: 1,
    status: "agreed",
    ...overrides,
  };
}

const packageIssue: RoutedIssue = {
  id: "issue-package",
  facts: ["package_count"],
  ruleIds: ["package_count_match"],
  severity: "critical",
  checks: [{ ruleId: "package_count_match", fact: "package_count", status: "fail", severity: "critical" }],
  canonicalFact: "package_count",
};

describe("groupIssues", () => {
  it("creates one issue from two failed checks that share a fact", () => {
    const issues = groupIssues([
      { ruleId: "package_count_match", facts: ["package_count"], status: "fail", severity: "critical" },
      { ruleId: "gross_gte_net", facts: ["gross_weight_kg", "net_weight_kg"], status: "fail", severity: "critical" },
      { ruleId: "net_weight_match", facts: ["net_weight_kg"], status: "fail", severity: "critical" },
    ]);

    expect(issues).toHaveLength(2);
    expect(issues.some((issue) => issue.facts.includes("net_weight_kg") && issue.ruleIds.length === 2)).toBe(true);
  });

  it("returns no issue when no failed checks exist", () => {
    expect(groupIssues([{ ruleId: "currency_match", fact: "currency", status: "pass", severity: "critical" }])).toEqual([]);
  });
});

describe("suggestFix", () => {
  it("points to the one disagreeing document with high confidence", () => {
    const claims = [
      claim({ document_id: "invoice", value: 40 }),
      claim({ document_id: "packing", document_type: "packing_list", value: 40 }),
      claim({ document_id: "bol", document_type: "bill_of_lading", value: 42 }),
    ];

    const fix = suggestFix({ ...packageIssue, canonicalClaim: claims[0] }, claims);
    expect(fix.suggested_fix_document).toBe("bol");
    expect(fix.confidence).toBe("high");
  });

  it("asks for review of the canonical document with low confidence when it is the outlier", () => {
    const canonical = claim({ document_id: "invoice", value: 42 });
    const claims = [
      canonical,
      claim({ document_id: "packing", document_type: "packing_list", value: 40 }),
      claim({ document_id: "bol", document_type: "bill_of_lading", value: 40 }),
    ];

    const fix = suggestFix({ ...packageIssue, canonicalClaim: canonical }, claims);
    expect(fix.suggested_fix_document).toBe("invoice");
    expect(fix.confidence).toBe("low");
  });

  it("asks buyer or forwarder when there is no majority", () => {
    const claims = [
      claim({ document_id: "invoice", value: 40 }),
      claim({ document_id: "packing", document_type: "packing_list", value: 41 }),
      claim({ document_id: "bol", document_type: "bill_of_lading", value: 42 }),
    ];

    const fix = suggestFix({ ...packageIssue, canonicalClaim: claims[0] }, claims);
    expect(fix.suggested_fix_document).toBeNull();
    expect(fix.message).toBe("ask buyer or forwarder");
  });
});

describe("discrepancy records", () => {
  it("returns canonical, conflicts and the routing suggestion", () => {
    const canonical = claim({ document_id: "invoice", value: 40, page: 2 });
    const claims = [
      canonical,
      claim({ document_id: "packing", document_type: "packing_list", value: 40, page: 3 }),
      claim({ document_id: "bol", document_type: "bill_of_lading", value: 42, page: 4 }),
    ];

    const record = createDiscrepancyRecord({ ...packageIssue, canonicalClaim: canonical }, claims);
    expect(record.rule).toBe("package_count_match");
    expect(record.canonical).toEqual({ doc: "invoice", value: 40, page: 2 });
    expect(record.conflicts).toEqual([{ doc: "bol", value: 42, page: 4 }]);
    expect(record.suggested_fix).toBe("bol");
    expect(record.confidence).toBe("high");
  });
});

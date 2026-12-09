import { describe, expect, it } from "vitest";
import { canonicalValue, mergeClaims, type LedgerClaim } from "../src/lib/extract/merge";

function makeClaim(overrides: Partial<LedgerClaim>): LedgerClaim {
  return {
    document_id: "doc-inv",
    document_type: "commercial_invoice",
    fact: "invoice_number",
    raw_text: "SL-EXP-2026-1001",
    value: "SL-EXP-2026-1001",
    unit: null,
    page: 1,
    snippet: "Invoice No: SL-EXP-2026-1001",
    confidence: 0.95,
    path: "A",
    model_id: "gemini-2.5-flash",
    status: "proposed",
    ...overrides,
  };
}

const RANKING = [
  "shipment_profile",
  "purchase_order",
  "commercial_invoice",
  "packing_list",
  "bill_of_lading",
];

describe("mergeClaims", () => {
  it("marks both claims agreed when A and B match after normalisation", () => {
    const a = makeClaim({
      path: "A",
      value: "sl-exp-2026-1001",
    });
    const b = makeClaim({
      path: "B",
      model_id: null,
      value: "SL EXP 2026 1001",
    });

    const merged = mergeClaims([a], [b]);
    expect(merged).toHaveLength(2);
    expect(merged[0].status).toBe("agreed");
    expect(merged[1].status).toBe("agreed");
    expect(merged[0].singleReader).toBe(false);
    expect(merged[1].singleReader).toBe(false);
  });

  it("marks both claims disputed when A and B disagree", () => {
    const a = makeClaim({
      fact: "package_count",
      path: "A",
      value: 40,
      unit: "cartons",
    });
    const b = makeClaim({
      fact: "package_count",
      path: "B",
      model_id: null,
      value: 45,
      unit: "cartons",
    });

    const merged = mergeClaims([a], [b]);
    expect(merged).toHaveLength(2);
    expect(merged[0].status).toBe("disputed");
    expect(merged[1].status).toBe("disputed");
    expect(merged[0].singleReader).toBe(false);
  });

  it("marks single-reader claims as proposed with singleReader true", () => {
    const onlyA = makeClaim({
      fact: "incoterm",
      path: "A",
      value: "FOB",
    });
    const onlyB = makeClaim({
      fact: "net_weight_kg",
      path: "B",
      model_id: null,
      value: 1000,
      unit: "kg",
    });

    const merged = mergeClaims([onlyA], [onlyB]);
    expect(merged).toHaveLength(2);
    for (const c of merged) {
      expect(c.status).toBe("proposed");
      expect(c.singleReader).toBe(true);
    }
  });
});

describe("canonicalValue", () => {
  it("prefers person-confirmed or corrected claims over all other claims", () => {
    const invoiceAgreed = makeClaim({
      document_id: "doc-inv",
      document_type: "commercial_invoice",
      fact: "net_weight_kg",
      value: 1000,
      unit: "kg",
      status: "agreed",
    });
    const packingConfirmed = makeClaim({
      document_id: "doc-pl",
      document_type: "packing_list",
      fact: "net_weight_kg",
      value: 980,
      unit: "kg",
      path: "M",
      model_id: null,
      status: "confirmed",
      confirmed_by: "user-1",
    });

    const res = canonicalValue("net_weight_kg", [invoiceAgreed, packingConfirmed], RANKING);
    expect(res.value).toBe(980);
    expect(res.reason).toBe("confirmed");
    expect(res.claim?.document_id).toBe("doc-pl");

    const corrected = makeClaim({
      ...packingConfirmed,
      value: 985,
      status: "corrected",
    });
    const resCorrected = canonicalValue("net_weight_kg", [invoiceAgreed, packingConfirmed, corrected], RANKING);
    expect(resCorrected.value).toBe(985);
    expect(resCorrected.reason).toBe("corrected");
  });

  it("selects the highest-ranked document when unconfirmed", () => {
    const bolClaim = makeClaim({
      document_id: "doc-bol",
      document_type: "bill_of_lading",
      fact: "package_count",
      value: 42,
      status: "agreed",
    });
    const invClaim = makeClaim({
      document_id: "doc-inv",
      document_type: "commercial_invoice",
      fact: "package_count",
      value: 40,
      status: "proposed",
    });

    const res = canonicalValue("package_count", [bolClaim, invClaim], RANKING);
    expect(res.value).toBe(40);
    expect(res.reason).toBe("proposed");
    expect(res.claim?.document_type).toBe("commercial_invoice");
  });

  it("returns null with reason disputed when the highest-ranked document is disputed", () => {
    const invA = makeClaim({
      document_id: "doc-inv",
      document_type: "commercial_invoice",
      fact: "net_weight_kg",
      path: "A",
      value: 1000,
      status: "disputed",
    });
    const invB = makeClaim({
      document_id: "doc-inv",
      document_type: "commercial_invoice",
      fact: "net_weight_kg",
      path: "B",
      model_id: null,
      value: 1050,
      status: "disputed",
    });
    const plAgreed = makeClaim({
      document_id: "doc-pl",
      document_type: "packing_list",
      fact: "net_weight_kg",
      path: "A",
      value: 1000,
      status: "agreed",
    });

    const res = canonicalValue("net_weight_kg", [invA, invB, plAgreed], RANKING);
    expect(res.value).toBeNull();
    expect(res.claim).toBeNull();
    expect(res.reason).toBe("disputed");
  });

  it("returns null with reason missing when no claims exist for the fact", () => {
    const res = canonicalValue("incoterm", [], RANKING);
    expect(res.value).toBeNull();
    expect(res.reason).toBe("missing");
  });
});

import { describe, expect, it } from "vitest";
import { canApprove, evaluateGates, type GateShipmentInput } from "../src/lib/rules/gates";

function makePassingShipment(): GateShipmentInput {
  return {
    documents: [
      { id: "doc-1", doc_type: "commercial_invoice", superseded: false },
      { id: "doc-2", doc_type: "packing_list", superseded: false },
      { id: "doc-3", doc_type: "bill_of_lading", superseded: false },
    ],
    claims: [
      { document_id: "doc-1", fact: "invoice_number", status: "confirmed", value: "SL-EXP-2026-1001" },
      { document_id: "doc-1", fact: "quantity", status: "confirmed", value: 1000 },
      { document_id: "doc-2", fact: "package_count", status: "corrected", value: 40 },
      { document_id: "doc-2", fact: "net_weight_kg", status: "confirmed", value: 1000 },
      { document_id: "doc-2", fact: "gross_weight_kg", status: "confirmed", value: 1060 },
      { document_id: "doc-1", fact: "currency", status: "confirmed", value: "USD" },
      { document_id: "doc-1", fact: "total_value", status: "confirmed", value: 5200 },
    ],
    issues: [{ id: "iss-1", severity: "warning", status: "open" }],
  };
}

describe("evaluateGates", () => {
  it("passes all gates when required documents, confirmed critical claims, and no open critical issues", () => {
    const evalResult = evaluateGates(makePassingShipment());
    expect(evalResult.passed).toBe(true);
    expect(evalResult.gates.every((g) => g.status === "pass")).toBe(true);
  });

  it("fails when a required document is missing or superseded", () => {
    const shipment = makePassingShipment();
    shipment.documents[1].superseded = true;

    const evalResult = evaluateGates(shipment);
    expect(evalResult.passed).toBe(false);
    const docsGate = evalResult.gates.find((g) => g.id === "required_documents_present");
    expect(docsGate?.status).toBe("fail");
    expect(docsGate?.reason).toContain("packing_list");
  });

  it("fails when a critical claim is disputed", () => {
    const shipment = makePassingShipment();
    shipment.claims.push({
      document_id: "doc-3",
      fact: "package_count",
      status: "disputed",
      value: 45,
    });

    const evalResult = evaluateGates(shipment);
    expect(evalResult.passed).toBe(false);
    const claimsGate = evalResult.gates.find((g) => g.id === "no_disputed_or_unconfirmed_critical_claims");
    expect(claimsGate?.status).toBe("fail");
    expect(claimsGate?.reason).toContain("Disputed critical claims");
  });

  it("fails when a critical claim is unconfirmed", () => {
    const shipment = makePassingShipment();
    shipment.claims[0].status = "agreed";

    const evalResult = evaluateGates(shipment);
    expect(evalResult.passed).toBe(false);
    const claimsGate = evalResult.gates.find((g) => g.id === "no_disputed_or_unconfirmed_critical_claims");
    expect(claimsGate?.status).toBe("fail");
    expect(claimsGate?.reason).toContain("invoice_number");
  });

  it("fails when a critical issue is open, assigned, in progress, or overridden without a reason", () => {
    for (const status of ["open", "assigned", "in_progress", "rechecked"]) {
      const shipment = makePassingShipment();
      shipment.issues.push({ id: "iss-2", severity: "critical", status });
      expect(evaluateGates(shipment).passed).toBe(false);
    }

    const overriddenNoReason = makePassingShipment();
    overriddenNoReason.issues.push({ id: "iss-3", severity: "critical", status: "overridden", waiver_reason: "   " });
    expect(evaluateGates(overriddenNoReason).passed).toBe(false);
  });

  it("passes when a critical issue is resolved or overridden with a written reason", () => {
    const shipment = makePassingShipment();
    shipment.issues.push(
      { id: "iss-2", severity: "critical", status: "resolved" },
      {
        id: "iss-4",
        severity: "critical",
        status: "overridden",
        waiver_reason: "Confirmed by buyer email on 2026-10-12",
      },
    );

    const evalResult = evaluateGates(shipment);
    expect(evalResult.passed).toBe(true);
  });
});

describe("canApprove", () => {
  it("blocks non-owner roles even when all gates pass", () => {
    const evalResult = evaluateGates(makePassingShipment());
    expect(canApprove("documentation", evalResult).allowed).toBe(false);
    expect(canApprove("viewer", evalResult).allowed).toBe(false);
  });

  it("blocks owner when any gate fails", () => {
    const shipment = makePassingShipment();
    shipment.issues.push({ id: "iss-2", severity: "critical", status: "open" });
    const evalResult = evaluateGates(shipment);
    expect(canApprove("owner", evalResult).allowed).toBe(false);
  });

  it("allows owner when all gates pass", () => {
    const evalResult = evaluateGates(makePassingShipment());
    expect(canApprove("owner", evalResult).allowed).toBe(true);
  });
});

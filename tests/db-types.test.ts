import { describe, expect, it } from "vitest";
import { claimSchema, organisationRoleSchema, organisationSchema } from "../src/lib/db/types";

describe("database zod schemas", () => {
  it("validates organisation roles", () => {
    expect(organisationRoleSchema.parse("owner")).toBe("owner");
  });

  it("validates organisations", () => {
    expect(organisationSchema.parse({
      id: "20000000-0000-4000-8000-000000000001",
      organisation_id: "20000000-0000-4000-8000-000000000001",
      name: "ExportReady Demo Organisation",
      created_at: "2026-12-09T00:00:00Z",
      updated_at: "2026-12-09T00:00:00Z",
    }).name).toBe("ExportReady Demo Organisation");
  });

  it("validates a proposed claim", () => {
    expect(claimSchema.parse({
      id: "40000000-0000-4000-8000-000000000001",
      organisation_id: "20000000-0000-4000-8000-000000000001",
      shipment_id: "30000000-0000-4000-8000-000000000001",
      document_id: "50000000-0000-4000-8000-000000000001",
      fact: "invoice_number",
      raw_text: "Invoice No: SL-EXP-2026-1001",
      value: "SL-EXP-2026-1001",
      confidence: 0.95,
      path: "A",
      model_id: "test-model",
      status: "proposed",
      created_at: "2026-12-09T00:00:00Z",
      updated_at: "2026-12-09T00:00:00Z",
    }).status).toBe("proposed");
  });
});

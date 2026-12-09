import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { exportReport, REPORT_DISCLAIMER, REPORT_TITLE } from "../src/lib/report/export";

describe("exportReport", () => {
  it("generates a valid PDF and CSV with required title, disclaimer, and sections", async () => {
    const report = await exportReport({
      shipment: {
        id: "ship-1",
        shipment_reference: "SHP-2026-001",
        status: "approved",
      },
      documents: [
        {
          id: "doc-1",
          doc_type: "commercial_invoice",
          version: 2,
          superseded: false,
          page_count: 1,
          sha256: "abcdef1234567890",
        },
      ],
      claims: [
        {
          document_id: "doc-1",
          fact: "invoice_number",
          value: "SL-EXP-2026-1001",
          unit: null,
          status: "confirmed",
          confirmed_by: "user-owner",
        },
      ],
      issues: [
        {
          id: "iss-1",
          severity: "critical",
          status: "waived",
          suggested_fix_document: "packing_list",
          explanation: "Minor carton count variance",
          waiver_reason: "Confirmed by forwarder",
        },
      ],
      approvals: [
        {
          id: "app-1",
          approver: "user-owner",
          decision: "approved",
          comments: "Ready for dispatch",
          created_at: "2026-10-15T10:00:00Z",
        },
      ],
      auditEvents: [
        {
          id: "aud-1",
          actor: "user-owner",
          action: "shipment.approved",
          entity: "shipments",
          entity_id: "ship-1",
          created_at: "2026-10-15T10:00:00Z",
        },
      ],
    });

    expect(report.title).toBe(REPORT_TITLE);
    expect(report.disclaimer).toBe(REPORT_DISCLAIMER);

    const loadedPdf = await PDFDocument.load(report.pdfBytes);
    expect(loadedPdf.getPageCount()).toBeGreaterThanOrEqual(1);

    expect(report.csv).toContain(REPORT_TITLE);
    expect(report.csv).toContain(REPORT_DISCLAIMER);
    expect(report.csv).toContain("DOCUMENTS AND VERSIONS");
    expect(report.csv).toContain("CONFIRMED CRITICAL VALUES");
    expect(report.csv).toContain("ISSUES AND WAIVERS");
    expect(report.csv).toContain("APPROVALS");
    expect(report.csv).toContain("AUDIT SUMMARY");
    expect(report.csv).toContain("SL-EXP-2026-1001");
    expect(report.csv).toContain("Confirmed by forwarder");

    const lowerCsv = report.csv.toLowerCase();
    expect(lowerCsv).not.toContain("customs approved");
    expect(lowerCsv).not.toContain("guaranteed clearance");
  });
});

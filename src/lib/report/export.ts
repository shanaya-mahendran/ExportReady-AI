import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { CRITICAL_FACTS } from "../rules/gates";

export const REPORT_TITLE = "Internal document-readiness check";
export const REPORT_DISCLAIMER =
  "Prepared by the exporter. Not customs approval or legal advice. Verify requirements with your broker.";

export interface ReportDocument {
  id: string;
  doc_type: string;
  version: number;
  superseded: boolean;
  page_count?: number | null;
  sha256?: string | null;
}

export interface ReportClaim {
  id?: string;
  document_id?: string;
  fact: string;
  value: unknown;
  unit?: string | null;
  status: string;
  confirmed_by?: string | null;
}

export interface ReportIssue {
  id: string;
  severity: string;
  status: string;
  suggested_fix_document?: string | null;
  explanation?: string | null;
  waiver_reason?: string | null;
}

export interface ReportApproval {
  id: string;
  approver: string;
  decision: string;
  comments?: string | null;
  created_at: string;
}

export interface ReportAuditEvent {
  id: string;
  actor?: string | null;
  action: string;
  entity: string;
  entity_id?: string | null;
  created_at: string;
}

export interface ExportReportInput {
  shipment: {
    id: string;
    shipment_reference?: string | null;
    status: string;
    created_at?: string;
  };
  documents: ReportDocument[];
  claims: ReportClaim[];
  issues: ReportIssue[];
  approvals: ReportApproval[];
  auditEvents: ReportAuditEvent[];
}

export interface ExportedReport {
  title: string;
  disclaimer: string;
  pdfBytes: Uint8Array;
  csv: string;
}

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function csvRow(cells: unknown[]): string {
  return cells.map(escapeCsvCell).join(",");
}

function formatClaimValue(value: unknown, unit?: string | null): string {
  const valStr =
    value === null || value === undefined
      ? ""
      : typeof value === "object"
        ? JSON.stringify(value)
        : String(value);
  return unit ? `${valStr} ${unit}`.trim() : valStr;
}

function getConfirmedCriticalClaims(claims: ReportClaim[]): ReportClaim[] {
  const criticalSet = new Set<string>(CRITICAL_FACTS);
  return claims.filter(
    (c) =>
      criticalSet.has(c.fact) &&
      (c.status === "confirmed" || c.status === "corrected"),
  );
}

function buildCsv(input: ExportReportInput): string {
  const lines: string[] = [];
  const ref = input.shipment.shipment_reference ?? input.shipment.id;

  lines.push(csvRow(["Title", REPORT_TITLE]));
  lines.push(csvRow(["Disclaimer", REPORT_DISCLAIMER]));
  lines.push(csvRow(["Shipment", ref, "Status", input.shipment.status]));
  lines.push("");

  lines.push(csvRow(["SECTION", "DOCUMENTS AND VERSIONS"]));
  lines.push(csvRow(["Document ID", "Type", "Version", "Superseded", "Pages", "SHA-256"]));
  for (const doc of input.documents) {
    lines.push(
      csvRow([
        doc.id,
        doc.doc_type,
        doc.version,
        doc.superseded ? "yes" : "no",
        doc.page_count ?? "",
        doc.sha256 ?? "",
      ]),
    );
  }
  lines.push("");

  lines.push(csvRow(["SECTION", "CONFIRMED CRITICAL VALUES"]));
  lines.push(csvRow(["Fact", "Value", "Status", "Document ID", "Confirmed By"]));
  for (const claim of getConfirmedCriticalClaims(input.claims)) {
    lines.push(
      csvRow([
        claim.fact,
        formatClaimValue(claim.value, claim.unit),
        claim.status,
        claim.document_id ?? "",
        claim.confirmed_by ?? "",
      ]),
    );
  }
  lines.push("");

  lines.push(csvRow(["SECTION", "ISSUES AND WAIVERS"]));
  lines.push(csvRow(["Issue ID", "Severity", "Status", "Suggested Fix Document", "Explanation", "Waiver Reason"]));
  for (const issue of input.issues) {
    lines.push(
      csvRow([
        issue.id,
        issue.severity,
        issue.status,
        issue.suggested_fix_document ?? "",
        issue.explanation ?? "",
        issue.waiver_reason ?? "",
      ]),
    );
  }
  lines.push("");

  lines.push(csvRow(["SECTION", "APPROVALS"]));
  lines.push(csvRow(["Approval ID", "Decision", "Approver", "Comments", "Timestamp"]));
  for (const app of input.approvals) {
    lines.push(csvRow([app.id, app.decision, app.approver, app.comments ?? "", app.created_at]));
  }
  lines.push("");

  lines.push(csvRow(["SECTION", "AUDIT SUMMARY"]));
  lines.push(csvRow(["Event ID", "Action", "Entity", "Entity ID", "Actor", "Timestamp"]));
  for (const ev of input.auditEvents) {
    lines.push(csvRow([ev.id, ev.action, ev.entity, ev.entity_id ?? "", ev.actor ?? "", ev.created_at]));
  }

  return lines.join("\n");
}

function wrapText(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [""];
}

async function buildPdf(input: ExportReportInput): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const margin = 45;
  let page: PDFPage = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  const ensureSpace = (needed: number) => {
    if (y - needed < margin) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
    }
  };

  const drawLine = (
    text: string,
    options: { font?: PDFFont; size?: number; color?: ReturnType<typeof rgb>; gap?: number } = {},
  ) => {
    const font = options.font ?? fontRegular;
    const size = options.size ?? 10;
    const color = options.color ?? rgb(0.12, 0.14, 0.18);
    const gap = options.gap ?? size + 5;
    for (const wrapped of wrapText(text, 88)) {
      ensureSpace(gap);
      page.drawText(wrapped, { x: margin, y, size, font, color });
      y -= gap;
    }
  };

  const drawSection = (heading: string) => {
    y -= 6;
    ensureSpace(22);
    drawLine(heading, { font: fontBold, size: 12, color: rgb(0.08, 0.2, 0.38), gap: 17 });
  };

  // Title & Disclaimer
  drawLine(REPORT_TITLE, { font: fontBold, size: 18, color: rgb(0.06, 0.15, 0.3), gap: 24 });
  drawLine(REPORT_DISCLAIMER, { font: fontRegular, size: 9, color: rgb(0.35, 0.38, 0.43), gap: 14 });
  drawLine(
    `Shipment: ${input.shipment.shipment_reference ?? input.shipment.id} | Status: ${input.shipment.status}`,
    { font: fontBold, size: 10, gap: 16 },
  );

  // Documents & Versions
  drawSection("Documents and Versions");
  if (input.documents.length === 0) {
    drawLine("No documents recorded.");
  } else {
    for (const doc of input.documents) {
      drawLine(
        `- ${doc.doc_type} (v${doc.version}) | ${doc.superseded ? "Superseded" : "Active"} | Pages: ${doc.page_count ?? "n/a"} | SHA256: ${doc.sha256 ? doc.sha256.slice(0, 12) : "n/a"}`,
      );
    }
  }

  // Confirmed Critical Values
  drawSection("Confirmed Critical Values");
  const confirmed = getConfirmedCriticalClaims(input.claims);
  if (confirmed.length === 0) {
    drawLine("No confirmed critical values.");
  } else {
    for (const claim of confirmed) {
      drawLine(
        `- ${claim.fact}: ${formatClaimValue(claim.value, claim.unit)} (${claim.status})`,
      );
    }
  }

  // Issues & Waivers
  drawSection("Issues and Waivers");
  if (input.issues.length === 0) {
    drawLine("No issues recorded.");
  } else {
    for (const issue of input.issues) {
      const waiver = issue.waiver_reason ? ` | Waiver: ${issue.waiver_reason}` : "";
      drawLine(
        `- [${issue.severity.toUpperCase()}] ${issue.status} | Fix: ${issue.suggested_fix_document ?? "n/a"}${waiver}${issue.explanation ? ` — ${issue.explanation}` : ""}`,
      );
    }
  }

  // Approvals
  drawSection("Approvals");
  if (input.approvals.length === 0) {
    drawLine("No approvals recorded.");
  } else {
    for (const app of input.approvals) {
      drawLine(
        `- ${app.decision.toUpperCase()} by ${app.approver} at ${app.created_at}${app.comments ? ` (${app.comments})` : ""}`,
      );
    }
  }

  // Audit Summary
  drawSection("Audit Summary");
  if (input.auditEvents.length === 0) {
    drawLine("No audit events recorded.");
  } else {
    for (const ev of input.auditEvents) {
      drawLine(`- ${ev.created_at} | ${ev.action} on ${ev.entity} by ${ev.actor ?? "system"}`);
    }
  }

  return pdfDoc.save();
}

export async function exportReport(input: ExportReportInput): Promise<ExportedReport> {
  const [pdfBytes, csv] = await Promise.all([buildPdf(input), Promise.resolve(buildCsv(input))]);
  return {
    title: REPORT_TITLE,
    disclaimer: REPORT_DISCLAIMER,
    pdfBytes,
    csv,
  };
}

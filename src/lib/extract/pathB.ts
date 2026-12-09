import os from "node:os";
import { createWorker } from "tesseract.js";
import { z } from "zod";

export type PathBClaim = {
  fact: string;
  raw_text: string;
  value: string | number | null;
  unit: string | null;
  page: number;
  snippet: string;
  confidence: number;
  path: "B";
  model_id: null;
  status: "proposed";
};

export type PdfTextPage = {
  page: number;
  text: string;
};

export const pathBClaimSchema = z.object({
  fact: z.string().min(1),
  raw_text: z.string().min(1),
  value: z.union([z.string(), z.number(), z.null()]),
  unit: z.string().nullable(),
  page: z.number().int().positive(),
  snippet: z.string(),
  confidence: z.number().min(0).max(1),
  path: z.literal("B"),
  model_id: z.null(),
  status: z.literal("proposed"),
});

const labelledNumber = (
  text: string,
  labels: string[],
  page: number,
  unit: string | null = null,
): Omit<PathBClaim, "fact"> | null => {
  for (const label of labels) {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = text.match(new RegExp(`${escaped}\\s*[:=-]?\\s*([0-9][0-9,]*(?:\\.[0-9]+)?)\\s*(kg|lb|cartons?|packages?|usd|eur|gbp)?`, "i"));
    if (!match) continue;

    const rawNumber = match[1].replace(/,/g, "");
    const detectedUnit = match[2]?.toLowerCase() ?? unit;
    const line = text.slice(Math.max(0, match.index! - 30), Math.min(text.length, match.index! + match[0].length + 30)).replace(/\s+/g, " ").trim();
    return {
      raw_text: match[0].trim(),
      value: Number(rawNumber),
      unit: detectedUnit ?? null,
      page,
      snippet: line,
      confidence: 0.98,
      path: "B",
      model_id: null,
      status: "proposed",
    };
  }
  return null;
};

const labelledText = (
  text: string,
  labels: string[],
  pattern: RegExp,
  page: number,
): Omit<PathBClaim, "fact"> | null => {
  for (const label of labels) {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = text.match(new RegExp(`${escaped}\\s*[:=-]?\\s*(${pattern.source})`, "i"));
    if (!match) continue;

    const line = text.slice(Math.max(0, match.index! - 30), Math.min(text.length, match.index! + match[0].length + 30)).replace(/\s+/g, " ").trim();
    return {
      raw_text: match[0].trim(),
      value: match[1].trim(),
      unit: null,
      page,
      snippet: line,
      confidence: 0.98,
      path: "B",
      model_id: null,
      status: "proposed",
    };
  }
  return null;
};

function claimForFact(fact: string, value: Omit<PathBClaim, "fact"> | null): PathBClaim | null {
  if (!value) return null;
  const claim = { fact, ...value };
  return pathBClaimSchema.parse(claim);
}

export function parsePathBText(pages: PdfTextPage[]): PathBClaim[] {
  const claims: PathBClaim[] = [];

  for (const { page, text } of pages) {
    const compact = text.replace(/\r/g, " ").replace(/\s+/g, " ").trim();

    const parsers: Array<[string, Omit<PathBClaim, "fact"> | null]> = [
      ["invoice_number", labelledText(compact, ["Invoice No", "Invoice Number", "Reference Invoice", "Ref. Invoice"], /[A-Z0-9][A-Z0-9._/-]{3,}/, page)],
      ["quantity", labelledNumber(compact, ["Quantity", "Qty"], page)],
      ["package_count", labelledNumber(compact, ["Total Packages", "Package Count", "Packages"], page, "cartons")],
      ["net_weight_kg", labelledNumber(compact, ["Net Weight", "Net.Wt."], page, "kg")],
      ["gross_weight_kg", labelledNumber(compact, ["Gross Weight", "Gross-Weight"], page, "kg")],
      ["currency", (() => {
        const currencyMatch = compact.match(/(?:TOTAL\s*:|Total\s*)\s*(?:\((USD|EUR|GBP)\)|\b(USD|EUR|GBP)\b)/i);
        if (!currencyMatch) return null;
        const code = (currencyMatch[1] ?? currencyMatch[2]).toUpperCase();
        return {
          raw_text: currencyMatch[0].trim(),
          value: code,
          unit: null,
          page,
          snippet: compact.slice(Math.max(0, currencyMatch.index! - 20), Math.min(compact.length, currencyMatch.index! + currencyMatch[0].length + 20)).trim(),
          confidence: 0.98,
          path: "B" as const,
          model_id: null,
          status: "proposed" as const,
        };
      })()],
      ["total_value", labelledNumber(compact, ["Grand Total", "Total Value"], page)],
      ["invoice_date", labelledText(compact, ["Invoice Date", "Date"], /\d{4}-\d{2}-\d{2}|\d{1,2}[/. -]\d{1,2}[/. -]\d{2,4}/, page)],
      ["ship_date", labelledText(compact, ["Ship Date", "ShipDate", "Shipment Date"], /\d{4}-\d{2}-\d{2}|\d{1,2}[/. -]\d{1,2}[/. -]\d{2,4}/, page)],
    ];

    for (const [fact, parsed] of parsers) {
      const claim = claimForFact(fact, parsed);
      if (claim) claims.push(claim);
    }

    if (/\b(?:Quantity|Qty)\b/i.test(compact) || /\d+\s+(?:kg|lb)\s+\d+(?:\.\d+)?\s+\d+(?:\.\d+)/i.test(compact)) {
      const tableMatches = [...compact.matchAll(/([0-9][0-9,]*(?:\.[0-9]+)?)\s+(kg|lb)\s+([0-9][0-9,]*(?:\.[0-9]+)?)\s+([0-9][0-9,]*(?:\.[0-9]+)?)/gi)];
      if (tableMatches.length > 0) {
        const quantities = tableMatches.map((match) => Number(match[1].replace(/,/g, "")));
        const totalQuantity = quantities.reduce((sum, value) => sum + value, 0);
        const first = tableMatches[0];
        const claim = claimForFact("quantity", {
          raw_text: `${tableMatches.map((match) => match[1]).join(" + ")} ${first[2].toLowerCase()}`,
          value: totalQuantity,
          unit: first[2].toLowerCase(),
          page,
          snippet: compact.slice(Math.max(0, first.index! - 30), Math.min(compact.length, first.index! + 180)).trim(),
          confidence: 0.99,
          path: "B",
          model_id: null,
          status: "proposed",
        });
        if (claim) claims.push(claim);
      }
    }

    if (!parsers.some(([fact, parsed]) => fact === "total_value" && parsed)) {
      const totalMatch = compact.match(/(?:^|\s)(?:TOTAL|Grand\s*Total)\s*(?::|=|-)?\s*(?:\(?(?:USD|EUR|GBP)\)?\s*)?([0-9][0-9,]*(?:\.[0-9]+)?)/i);
      if (totalMatch) {
        const claim = claimForFact("total_value", {
          raw_text: totalMatch[0].trim(),
          value: Number(totalMatch[1].replace(/,/g, "")),
          unit: null,
          page,
          snippet: compact.slice(Math.max(0, totalMatch.index! - 20), Math.min(compact.length, totalMatch.index! + totalMatch[0].length + 20)).trim(),
          confidence: 0.94,
          path: "B",
          model_id: null,
          status: "proposed",
        });
        if (claim) claims.push(claim);
      }
    }
  }

  const unique = new Map<string, PathBClaim>();
  for (const claim of claims) {
    const existing = unique.get(claim.fact);
    if (!existing || claim.confidence > existing.confidence) unique.set(claim.fact, claim);
  }
  return [...unique.values()].sort((a, b) => a.fact.localeCompare(b.fact));
}

async function ocrPage(pdfBytes: Uint8Array, pageNumber: number): Promise<string> {
  const { getDocument, version } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  void version;
  const { createCanvas } = await import("@napi-rs/canvas");

  const document = await getDocument({ data: pdfBytes.slice() }).promise;
  const page = await document.getPage(pageNumber);
  const viewport = page.getViewport({ scale: 2 });
  const canvas = createCanvas(viewport.width, viewport.height);
  const context = canvas.getContext("2d");

  await page.render({
    canvasContext: context as unknown as CanvasRenderingContext2D,
    canvas: canvas as unknown as HTMLCanvasElement,
    viewport,
  }).promise;

  const worker = await createWorker("eng", undefined, {
    cachePath: os.tmpdir(),
  });
  try {
    const result = await worker.recognize(canvas.toBuffer("image/png"));
    return result.data.text;
  } finally {
    await worker.terminate();
  }
}

/** Reads the text layer of every page, with OCR as a fallback. */
export async function extractPdfPages(pdfBytes: Uint8Array): Promise<PdfTextPage[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const document = await pdfjs.getDocument({ data: pdfBytes.slice() }).promise;
  const pages: PdfTextPage[] = [];

  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
    const page = await document.getPage(pageNumber);
    const textContent = await page.getTextContent();
    const text = textContent.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();

    let pageText = text;
    if (text.length < 30) {
      pageText = await ocrPage(pdfBytes, pageNumber);
    }

    pages.push({ page: pageNumber, text: pageText });
  }

  return pages;
}

async function ocrImageBytes(bytes: Uint8Array): Promise<string> {
  const os = await import("node:os");
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng", undefined, {
    cachePath: os.tmpdir(),
  });
  try {
    const result = await worker.recognize(Buffer.from(bytes));
    return result.data.text ?? "";
  } finally {
    await worker.terminate();
  }
}

/** Reads the text of an image (PNG/JPEG) via OCR. */
export async function extractImagePage(bytes: Uint8Array): Promise<PdfTextPage[]> {
  const text = (await ocrImageBytes(bytes)).replace(/\s+/g, " ").trim();
  return [{ page: 1, text }];
}

/** Reads the text layer of every page, with OCR as a fallback. Handles PDFs and images. */
export async function extractDocumentPages(
  bytes: Uint8Array,
  mimeType = "application/pdf",
): Promise<PdfTextPage[]> {
  if (mimeType.startsWith("image/")) {
    return extractImagePage(bytes);
  }
  return extractPdfPages(bytes);
}

export async function extractPathB(
  bytes: Uint8Array,
  mimeType = "application/pdf",
): Promise<PathBClaim[]> {
  const pages = await extractDocumentPages(bytes, mimeType);
  return parsePathBText(pages);
}

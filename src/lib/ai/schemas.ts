import { z } from "zod";

export const documentTypeSchema = z.enum([
  "invoice",
  "packing_list",
  "bill_of_lading",
  "air_waybill",
  "purchase_order",
  "certificate",
  "unknown",
]);

export type DocumentType = z.infer<typeof documentTypeSchema>;

export const extractedFieldSchema = z.object({
  fact: z.string().min(1),
  raw_text: z.string().nullable(),
  value: z.union([z.string(), z.number(), z.boolean(), z.array(z.unknown()), z.null()]),
  unit: z.string().nullable(),
  page: z.number().int().positive().nullable(),
  snippet: z.string().nullable(),
  confidence: z.number().min(0).max(1),
});

export type ExtractedField = z.infer<typeof extractedFieldSchema>;

export const extractionResultSchema = z.object({
  document_type: documentTypeSchema,
  fields: z.array(extractedFieldSchema),
});

export type ExtractionResult = z.infer<typeof extractionResultSchema>;

export const proposedClaimSchema = z.object({
  fact: z.string().min(1),
  raw_text: z.string().nullable(),
  value: z.union([z.string(), z.number(), z.boolean(), z.array(z.unknown()), z.null()]),
  unit: z.string().nullable(),
  page: z.number().int().positive().nullable(),
  snippet: z.string().nullable(),
  confidence: z.number().min(0).max(1),
  path: z.literal("A"),
  model_id: z.string().min(1),
  status: z.literal("proposed"),
  shipment_id: z.string().uuid().optional(),
  document_id: z.string().uuid().optional(),
  organisation_id: z.string().uuid().optional(),
});

export type ProposedClaim = z.infer<typeof proposedClaimSchema>;

export type ExtractDocumentOutcome =
  | {
      status: "ok";
      data: ExtractionResult;
      model_id: string;
      file_sha256: string;
      cached: boolean;
    }
  | {
      status: "failed";
      error: string;
      model_id: string;
      file_sha256: string;
    };

export function getExtractionJsonSchema(): unknown {
  return z.toJSONSchema(extractionResultSchema);
}

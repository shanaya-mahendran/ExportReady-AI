import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";
import { createClient } from "@supabase/supabase-js";
import { getModelConfig } from "../config";
import {
  extractionResultSchema,
  getExtractionJsonSchema,
  type ExtractDocumentOutcome,
  type ExtractionResult,
  type ProposedClaim,
} from "./schemas";

const DEFAULT_CACHE_KIND = "extract";
const MAX_RETRY_ATTEMPTS = 3;
const BASE_BACKOFF_MS = 1000;

export interface AiCacheAdapter<T = unknown> {
  get(fileSha256: string, kind: string, modelId: string): Promise<unknown | null>;
  set(fileSha256: string, kind: string, modelId: string, response: T): Promise<void>;
}

export interface ExtractDocumentOptions {
  kind?: string;
  cache?: AiCacheAdapter<ExtractionResult>;
  apiKey?: string;
  modelId?: string;
  systemPrompt?: string;
  baseBackoffMs?: number;
  generateContent?: (params: {
    model: string;
    contents: unknown;
    config: Record<string, unknown>;
  }) => Promise<{ text?: string | null }>;
}

export function createSupabaseCacheAdapter<T = unknown>(): AiCacheAdapter<T> | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceKey) {
    return null;
  }

  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  return {
    async get(fileSha256, kind, modelId) {
      const { data, error } = await supabase
        .from("ai_cache")
        .select("response")
        .eq("file_sha256", fileSha256)
        .eq("kind", kind)
        .eq("model_id", modelId)
        .maybeSingle();

      if (error || !data) {
        return null;
      }
      return data.response;
    },
    async set(fileSha256, kind, modelId, response) {
      await supabase.from("ai_cache").upsert(
        {
          file_sha256: fileSha256,
          kind,
          model_id: modelId,
          response,
        },
        { onConflict: "file_sha256,kind,model_id" },
      );
    },
  };
}

export function computeSha256(bytes: Uint8Array | string): string {
  return createHash("sha256").update(bytes).digest("hex");
}

async function loadExtractPrompt(): Promise<string> {
  const promptPath = path.resolve(process.cwd(), "prompts", "extract.md");
  return readFile(promptPath, "utf8");
}

function isRetryableStatusError(err: unknown): boolean {
  if (!err || typeof err !== "object") {
    return false;
  }
  const record = err as Record<string, unknown>;
  const status =
    typeof record.status === "number"
      ? record.status
      : typeof record.code === "number"
        ? record.code
        : undefined;

  if (status === 429 || (status !== undefined && status >= 500 && status < 600)) {
    return true;
  }

  const message = typeof record.message === "string" ? record.message : "";
  return /\b(429|500|502|503|504|rate limit|resource exhausted|unavailable)\b/i.test(message);
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export async function callWithBackoff<T>(
  fn: () => Promise<T>,
  baseBackoffMs: number,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= MAX_RETRY_ATTEMPTS; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (!isRetryableStatusError(err) || attempt === MAX_RETRY_ATTEMPTS) {
        const msg = err instanceof Error ? err.message : String(err);
        throw new Error(`Gemini API request failed: ${msg}`);
      }
      const delayMs = baseBackoffMs * Math.pow(2, attempt);
      await sleep(delayMs);
    }
  }
  throw lastError;
}

function parseAndValidate(rawText: string | null | undefined):
  | { ok: true; data: ExtractionResult }
  | { ok: false; error: string } {
  if (!rawText || !rawText.trim()) {
    return { ok: false, error: "Empty response text from model" };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `Invalid JSON: ${msg}` };
  }

  const result = extractionResultSchema.safeParse(parsedJson);
  if (!result.success) {
    return {
      ok: false,
      error: result.error.issues
        .map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`)
        .join("; "),
    };
  }

  return { ok: true, data: result.data };
}

export async function extractDocument(
  pdfBytes: Uint8Array | Buffer,
  mimeType = "application/pdf",
  options: ExtractDocumentOptions = {},
): Promise<ExtractDocumentOutcome> {
  const bytes = pdfBytes instanceof Uint8Array ? pdfBytes : new Uint8Array(pdfBytes);
  const fileSha256 = computeSha256(bytes);
  const kind = options.kind ?? DEFAULT_CACHE_KIND;
  const modelId = options.modelId ?? getModelConfig().model;
  const cache = options.cache ?? createSupabaseCacheAdapter();

  if (cache) {
    const cachedRaw = await cache.get(fileSha256, kind, modelId);
    if (cachedRaw !== null) {
      const cachedParsed = extractionResultSchema.safeParse(cachedRaw);
      if (cachedParsed.success) {
        return {
          status: "ok",
          data: cachedParsed.data,
          model_id: modelId,
          file_sha256: fileSha256,
          cached: true,
        };
      }
    }
  }

  const generateFn =
    options.generateContent ??
    (async (params) => {
      const apiKey = options.apiKey ?? process.env.GEMINI_API_KEY?.trim();
      if (!apiKey) {
        throw new Error("GEMINI_API_KEY is not set in the environment");
      }
      const ai = new GoogleGenAI({ apiKey });
      return ai.models.generateContent(params as Parameters<typeof ai.models.generateContent>[0]);
    });

  const systemInstruction = options.systemPrompt ?? (await loadExtractPrompt());
  const base64Data = Buffer.from(bytes).toString("base64");
  const jsonSchema = getExtractionJsonSchema();
  const baseBackoffMs = options.baseBackoffMs ?? BASE_BACKOFF_MS;

  const baseContents = [
    {
      role: "user",
      parts: [
        { inlineData: { data: base64Data, mimeType } },
        { text: "Extract the document_type and all requested fields as JSON." },
      ],
    },
  ];

  const requestConfig: Record<string, unknown> = {
    systemInstruction,
    responseMimeType: "application/json",
    responseJsonSchema: jsonSchema,
  };

  const firstResponse = await callWithBackoff(
    () =>
      generateFn({
        model: modelId,
        contents: baseContents,
        config: requestConfig,
      }),
    baseBackoffMs,
  );

  const firstCheck = parseAndValidate(firstResponse.text);
  if (firstCheck.ok) {
    if (cache) {
      await cache.set(fileSha256, kind, modelId, firstCheck.data);
    }
    return {
      status: "ok",
      data: firstCheck.data,
      model_id: modelId,
      file_sha256: fileSha256,
      cached: false,
    };
  }

  // Retry once with a repair message including the validation error
  const repairContents = [
    ...baseContents,
    {
      role: "model",
      parts: [{ text: firstResponse.text ?? "" }],
    },
    {
      role: "user",
      parts: [
        {
          text: `Your previous JSON output failed schema validation with error: ${firstCheck.error}. Return ONLY valid JSON matching the schema.`,
        },
      ],
    },
  ];

  const repairResponse = await callWithBackoff(
    () =>
      generateFn({
        model: modelId,
        contents: repairContents,
        config: requestConfig,
      }),
    baseBackoffMs,
  );

  const repairCheck = parseAndValidate(repairResponse.text);
  if (repairCheck.ok) {
    if (cache) {
      await cache.set(fileSha256, kind, modelId, repairCheck.data);
    }
    return {
      status: "ok",
      data: repairCheck.data,
      model_id: modelId,
      file_sha256: fileSha256,
      cached: false,
    };
  }

  return {
    status: "failed",
    error: repairCheck.error,
    model_id: modelId,
    file_sha256: fileSha256,
  };
}

export function extractionToClaims(
  result: ExtractionResult,
  modelId: string,
  context: {
    shipment_id?: string;
    document_id?: string;
    organisation_id?: string;
  } = {},
): ProposedClaim[] {
  // A value without a page and a snippet has no evidence, so it is not a claim.
  const evidenced = result.fields.filter(
    (field) =>
      typeof field.page === "number" &&
      field.page >= 1 &&
      typeof field.snippet === "string" &&
      field.snippet.trim().length > 0,
  );

  return evidenced.map((field) => ({
    fact: field.fact,
    raw_text: field.raw_text,
    value: field.value,
    unit: field.unit,
    page: field.page,
    snippet: field.snippet,
    confidence: field.confidence,
    path: "A",
    model_id: modelId,
    status: "proposed",
    ...(context.shipment_id ? { shipment_id: context.shipment_id } : {}),
    ...(context.document_id ? { document_id: context.document_id } : {}),
    ...(context.organisation_id ? { organisation_id: context.organisation_id } : {}),
  }));
}

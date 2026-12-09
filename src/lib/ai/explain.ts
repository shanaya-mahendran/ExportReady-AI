import { readFile } from "node:fs/promises";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { getModelConfig } from "../config";
import type { DiscrepancyRecord } from "../rules/route";
import {
  callWithBackoff,
  computeSha256,
  createSupabaseCacheAdapter,
  type AiCacheAdapter,
} from "./gemini";

const BASE_BACKOFF_MS = 1000;
const BANNED_PHRASES_RE = /\b(customs\s+approved|compliant|guaranteed)\b/i;

export const explanationOutputSchema = z.object({
  summary: z.string().min(1),
  why_it_matters: z.string().min(1),
  suggested_action: z.string().min(1),
});

export type ExplanationOutput = z.infer<typeof explanationOutputSchema>;

export const emailDraftOutputSchema = z.object({
  subject: z.string().min(1),
  body: z.string().min(1),
});

export type EmailDraftOutput = z.infer<typeof emailDraftOutputSchema>;

export type AiRecordOutcome<T> =
  | {
      status: "ok";
      data: T;
      model_id: string;
      record_hash: string;
      cached: boolean;
    }
  | {
      status: "failed";
      error: string;
      model_id: string;
      record_hash: string;
    };

export interface ExplainOptions<T = unknown> {
  cache?: AiCacheAdapter<T>;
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

function extractNumbers(text: string): string[] {
  const matches = text.match(/\d[\d,]*(?:\.\d+)?/g) ?? [];
  return matches.map((m) => m.replace(/,/g, ""));
}

export function postCheckOutput(
  outputText: string,
  record: DiscrepancyRecord,
): { ok: true } | { ok: false; reason: string } {
  const bannedMatch = outputText.match(BANNED_PHRASES_RE);
  if (bannedMatch) {
    return {
      ok: false,
      reason: `Contains banned phrase "${bannedMatch[0]}"`,
    };
  }

  const recordNumbers = extractNumbers(JSON.stringify(record));
  const allowedStrings = new Set(recordNumbers);
  const allowedNumericValues = new Set(
    recordNumbers.map((n) => Number(n)).filter((n) => Number.isFinite(n)),
  );

  const outputNumbers = extractNumbers(outputText);
  for (const token of outputNumbers) {
    const num = Number(token);
    if (!allowedStrings.has(token) && !allowedNumericValues.has(num)) {
      return {
        ok: false,
        reason: `Contains number "${token}" not present in the discrepancy record`,
      };
    }
  }

  return { ok: true };
}

async function loadPrompt(filename: string): Promise<string> {
  const promptPath = path.resolve(process.cwd(), "prompts", filename);
  return readFile(promptPath, "utf8");
}

function parseAndValidate<T>(
  rawText: string | null | undefined,
  schema: z.ZodType<T>,
): { ok: true; data: T } | { ok: false; error: string } {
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

  const result = schema.safeParse(parsedJson);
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

async function runRecordPrompt<T>(params: {
  kind: "explain" | "email";
  promptFile: string;
  userPayload: unknown;
  record: DiscrepancyRecord;
  schema: z.ZodType<T>;
  flattenText: (data: T) => string;
  validateOutput?: (data: T) => { ok: true } | { ok: false; reason: string };
  options: ExplainOptions<T>;
}): Promise<AiRecordOutcome<T>> {
  const { kind, promptFile, userPayload, record, schema, flattenText, validateOutput, options } = params;
  const serializedPayload = JSON.stringify(userPayload);
  const recordHash = computeSha256(serializedPayload);
  const modelId = options.modelId ?? getModelConfig().model;
  const cache = options.cache ?? createSupabaseCacheAdapter<T>();

  if (cache) {
    const cachedRaw = await cache.get(recordHash, kind, modelId);
    if (cachedRaw !== null) {
      const cachedParsed = schema.safeParse(cachedRaw);
      const cachedPostCheck = cachedParsed.success
        ? postCheckOutput(flattenText(cachedParsed.data), record)
        : { ok: false as const, reason: "Invalid cached schema" };
      const cachedLimitCheck = cachedParsed.success && validateOutput
        ? validateOutput(cachedParsed.data)
        : { ok: true as const };
      if (cachedParsed.success && cachedPostCheck.ok && cachedLimitCheck.ok) {
        return {
          status: "ok",
          data: cachedParsed.data,
          model_id: modelId,
          record_hash: recordHash,
          cached: true,
        };
      }
    }
  }

  const generateFn =
    options.generateContent ??
    (async (req) => {
      const apiKey = options.apiKey ?? process.env.GEMINI_API_KEY?.trim();
      if (!apiKey) {
        throw new Error("GEMINI_API_KEY is not set in the environment");
      }
      const ai = new GoogleGenAI({ apiKey });
      return ai.models.generateContent(req as Parameters<typeof ai.models.generateContent>[0]);
    });

  const systemInstruction = options.systemPrompt ?? (await loadPrompt(promptFile));
  const baseBackoffMs = options.baseBackoffMs ?? BASE_BACKOFF_MS;
  const jsonSchema = z.toJSONSchema(schema);

  const baseContents = [
    {
      role: "user",
      parts: [{ text: serializedPayload }],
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

  const firstValidated = parseAndValidate(firstResponse.text, schema);
  let failureReason: string | null = null;

  if (firstValidated.ok) {
    const postCheck = postCheckOutput(flattenText(firstValidated.data), record);
    const limitCheck = validateOutput ? validateOutput(firstValidated.data) : { ok: true as const };
    if (postCheck.ok && limitCheck.ok) {
      if (cache) {
        await cache.set(recordHash, kind, modelId, firstValidated.data);
      }
      return {
        status: "ok",
        data: firstValidated.data,
        model_id: modelId,
        record_hash: recordHash,
        cached: false,
      };
    }
    failureReason = postCheck.ok ? (limitCheck.ok ? null : limitCheck.reason) : postCheck.reason;
  } else {
    failureReason = firstValidated.error;
  }

  // Reject and regenerate once on schema or post-check failure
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
          text: `Your previous output was rejected (${failureReason}). Regenerate valid JSON matching the schema using ONLY values and numbers from the record, and never use banned phrases ("customs approved", "compliant", "guaranteed").`,
        },
      ],
    },
  ];

  const retryResponse = await callWithBackoff(
    () =>
      generateFn({
        model: modelId,
        contents: repairContents,
        config: requestConfig,
      }),
    baseBackoffMs,
  );

  const retryValidated = parseAndValidate(retryResponse.text, schema);
  if (!retryValidated.ok) {
    return {
      status: "failed",
      error: retryValidated.error,
      model_id: modelId,
      record_hash: recordHash,
    };
  }

  const retryPostCheck = postCheckOutput(flattenText(retryValidated.data), record);
  const retryLimitCheck = validateOutput ? validateOutput(retryValidated.data) : { ok: true as const };
  if (!retryPostCheck.ok || !retryLimitCheck.ok) {
    const retryError = !retryPostCheck.ok
      ? retryPostCheck.reason
      : !retryLimitCheck.ok
        ? retryLimitCheck.reason
        : "Output failed validation";
    return {
      status: "failed",
      error: retryError,
      model_id: modelId,
      record_hash: recordHash,
    };
  }

  if (cache) {
    await cache.set(recordHash, kind, modelId, retryValidated.data);
  }

  return {
    status: "ok",
    data: retryValidated.data,
    model_id: modelId,
    record_hash: recordHash,
    cached: false,
  };
}

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export async function explainIssue(
  record: DiscrepancyRecord,
  options: ExplainOptions<ExplanationOutput> = {},
): Promise<AiRecordOutcome<ExplanationOutput>> {
  return runRecordPrompt({
    kind: "explain",
    promptFile: "explain.md",
    userPayload: record,
    record,
    schema: explanationOutputSchema,
    flattenText: (d) => `${d.summary} ${d.why_it_matters} ${d.suggested_action}`,
    validateOutput: (d) => {
      if (wordCount(d.summary) > 25) return { ok: false as const, reason: "summary exceeds 25 words" };
      if (wordCount(d.why_it_matters) > 30) return { ok: false as const, reason: "why_it_matters exceeds 30 words" };
      if (wordCount(d.suggested_action) > 25) return { ok: false as const, reason: "suggested_action exceeds 25 words" };
      return { ok: true as const };
    },
    options,
  });
}

export async function draftEmail(
  record: DiscrepancyRecord,
  recipientRole: string,
  options: ExplainOptions<EmailDraftOutput> = {},
): Promise<AiRecordOutcome<EmailDraftOutput>> {
  return runRecordPrompt({
    kind: "email",
    promptFile: "email.md",
    userPayload: { recipient_role: recipientRole, record },
    record,
    schema: emailDraftOutputSchema,
    flattenText: (d) => `${d.subject} ${d.body}`,
    validateOutput: (d) => {
      if (wordCount(d.body) > 120) return { ok: false as const, reason: "email body exceeds 120 words" };
      return { ok: true as const };
    },
    options,
  });
}

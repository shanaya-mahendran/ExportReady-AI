import { describe, expect, it } from "vitest";
import { extractDocument, extractionToClaims, type AiCacheAdapter } from "../src/lib/ai/gemini";
import { getExtractionJsonSchema, type ExtractionResult } from "../src/lib/ai/schemas";

const SAMPLE_RESULT: ExtractionResult = {
  document_type: "invoice",
  fields: [
    {
      fact: "invoice_number",
      raw_text: "SL-EXP-2026-1001",
      value: "SL-EXP-2026-1001",
      unit: null,
      page: 1,
      snippet: "Invoice No: SL-EXP-2026-1001",
      confidence: 0.98,
    },
    {
      fact: "total_value",
      raw_text: "USD 12450.00",
      value: 12450,
      unit: "USD",
      page: 1,
      snippet: "TOTAL: USD 12450.00",
      confidence: 0.97,
    },
  ],
};

function makeMemoryCache(): AiCacheAdapter & { store: Map<string, unknown> } {
  const store = new Map<string, unknown>();
  return {
    store,
    async get(sha, kind, modelId) {
      return store.get(`${sha}:${kind}:${modelId}`) ?? null;
    },
    async set(sha, kind, modelId, response) {
      store.set(`${sha}:${kind}:${modelId}`, response);
    },
  };
}

describe("Path A Gemini extraction", () => {
  it("generates a JSON schema from the zod extraction schema", () => {
    const schema = getExtractionJsonSchema() as Record<string, unknown>;
    expect(schema).toHaveProperty("type", "object");
    expect(schema).toHaveProperty("properties");
  });

  it("returns cached result without calling the model", async () => {
    const cache = makeMemoryCache();
    let calls = 0;
    const pdfBytes = Buffer.from("%PDF-1.4 sample-1");

    const first = await extractDocument(pdfBytes, "application/pdf", {
      modelId: "gemini-test",
      systemPrompt: "test",
      cache,
      generateContent: async () => {
        calls += 1;
        return { text: JSON.stringify(SAMPLE_RESULT) };
      },
    });
    expect(first.status).toBe("ok");
    if (first.status === "ok") {
      expect(first.cached).toBe(false);
    }

    const second = await extractDocument(pdfBytes, "application/pdf", {
      modelId: "gemini-test",
      systemPrompt: "test",
      cache,
      generateContent: async () => {
        calls += 1;
        return { text: JSON.stringify(SAMPLE_RESULT) };
      },
    });
    expect(second.status).toBe("ok");
    if (second.status === "ok") {
      expect(second.cached).toBe(true);
    }
    expect(calls).toBe(1);
  });

  it("retries once with a repair message on validation failure and succeeds", async () => {
    const cache = makeMemoryCache();
    let calls = 0;

    const outcome = await extractDocument(Buffer.from("%PDF-1.4 repair"), "application/pdf", {
      modelId: "gemini-test",
      systemPrompt: "test",
      cache,
      generateContent: async () => {
        calls += 1;
        if (calls === 1) {
          return { text: JSON.stringify({ document_type: "invalid_type", fields: [] }) };
        }
        return { text: JSON.stringify(SAMPLE_RESULT) };
      },
    });

    expect(calls).toBe(2);
    expect(outcome.status).toBe("ok");
  });

  it("returns failed when repair attempt also fails validation", async () => {
    const cache = makeMemoryCache();
    let calls = 0;

    const outcome = await extractDocument(Buffer.from("%PDF-1.4 fail"), "application/pdf", {
      modelId: "gemini-test",
      systemPrompt: "test",
      cache,
      generateContent: async () => {
        calls += 1;
        return { text: "not json" };
      },
    });

    expect(calls).toBe(2);
    expect(outcome.status).toBe("failed");
  });

  it("retries 429/5xx errors with exponential backoff", async () => {
    const cache = makeMemoryCache();
    let calls = 0;

    const outcome = await extractDocument(Buffer.from("%PDF-1.4 backoff"), "application/pdf", {
      modelId: "gemini-test",
      systemPrompt: "test",
      cache,
      baseBackoffMs: 1,
      generateContent: async () => {
        calls += 1;
        if (calls < 3) {
          const err = new Error("429 Too Many Requests") as Error & { status: number };
          err.status = 429;
          throw err;
        }
        return { text: JSON.stringify(SAMPLE_RESULT) };
      },
    });

    expect(calls).toBe(3);
    expect(outcome.status).toBe("ok");
  });

  it("converts extraction results into Path A proposed claims", () => {
    const claims = extractionToClaims(SAMPLE_RESULT, "gemini-test");
    expect(claims).toHaveLength(2);
    expect(claims[0]).toMatchObject({
      fact: "invoice_number",
      value: "SL-EXP-2026-1001",
      page: 1,
      path: "A",
      model_id: "gemini-test",
      status: "proposed",
    });
  });
});

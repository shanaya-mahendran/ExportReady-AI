import { describe, expect, it } from "vitest";
import {
  draftEmail,
  explainIssue,
  postCheckOutput,
  type EmailDraftOutput,
  type ExplanationOutput,
} from "../src/lib/ai/explain";
import type { AiCacheAdapter } from "../src/lib/ai/gemini";
import type { DiscrepancyRecord } from "../src/lib/rules/route";

const SAMPLE_RECORDS: DiscrepancyRecord[] = [
  {
    rule: "package_count_match",
    severity: "critical",
    canonical: { doc: "commercial_invoice", value: 40, page: 1 },
    conflicts: [{ doc: "packing_list", value: 45, page: 1 }],
    suggested_fix: "Review packing_list",
    suggested_fix_document: "packing_list",
    confidence: "high",
  },
  {
    rule: "net_weight_match",
    severity: "critical",
    canonical: { doc: "commercial_invoice", value: 1000, page: 1 },
    conflicts: [{ doc: "bill_of_lading", value: 1120, page: 2 }],
    suggested_fix: "Review bill_of_lading",
    suggested_fix_document: "bill_of_lading",
    confidence: "high",
  },
  {
    rule: "currency_match",
    severity: "critical",
    canonical: { doc: "commercial_invoice", value: "USD", page: 1 },
    conflicts: [{ doc: "bill_of_lading", value: "EUR", page: 1 }],
    suggested_fix: "Review bill_of_lading",
    suggested_fix_document: "bill_of_lading",
    confidence: "high",
  },
];

function makeMemoryCache<T>(): AiCacheAdapter<T> {
  const store = new Map<string, unknown>();
  return {
    async get(hash, kind, modelId) {
      return store.get(`${hash}:${kind}:${modelId}`) ?? null;
    },
    async set(hash, kind, modelId, response) {
      store.set(`${hash}:${kind}:${modelId}`, response);
    },
  };
}

describe("postCheckOutput", () => {
  it("rejects banned phrases", () => {
    const res1 = postCheckOutput("This pack is customs approved.", SAMPLE_RECORDS[0]);
    expect(res1.ok).toBe(false);

    const res2 = postCheckOutput("The shipment is compliant.", SAMPLE_RECORDS[0]);
    expect(res2.ok).toBe(false);

    const res3 = postCheckOutput("Clearance is guaranteed.", SAMPLE_RECORDS[0]);
    expect(res3.ok).toBe(false);
  });

  it("rejects numbers not in the record and allows numbers present in the record", () => {
    const bad = postCheckOutput("Invoice shows 99 cartons.", SAMPLE_RECORDS[0]);
    expect(bad.ok).toBe(false);

    const good = postCheckOutput(
      "Commercial invoice shows 40 on page 1 while packing_list shows 45 on page 1.",
      SAMPLE_RECORDS[0],
    );
    expect(good.ok).toBe(true);

    const formattedGood = postCheckOutput(
      "Invoice shows 1,000 kg while bill_of_lading shows 1,120 kg on page 2.",
      SAMPLE_RECORDS[1],
    );
    expect(formattedGood.ok).toBe(true);
  });
});

describe("explainIssue and draftEmail", () => {
  it("explains three sample records using only values from each record and caches by hash", async () => {
    const cache = makeMemoryCache<ExplanationOutput>();
    let calls = 0;

    for (const record of SAMPLE_RECORDS) {
      const responsePayload: ExplanationOutput = {
        summary: `Discrepancy on ${record.rule}: ${record.canonical.doc} has ${String(record.canonical.value)} vs ${record.conflicts[0].doc} ${String(record.conflicts[0].value)}.`,
        why_it_matters: `Mismatched values between ${record.canonical.doc} and ${record.conflicts[0].doc} can delay shipment review.`,
        suggested_action: `Check ${record.suggested_fix_document ?? "documents"} on page ${String(record.conflicts[0].page ?? 1)}.`,
      };

      const first = await explainIssue(record, {
        modelId: "gemini-test",
        systemPrompt: "test",
        cache,
        generateContent: async () => {
          calls += 1;
          return { text: JSON.stringify(responsePayload) };
        },
      });

      expect(first.status).toBe("ok");
      if (first.status === "ok") {
        expect(first.cached).toBe(false);
        expect(first.data).toEqual(responsePayload);
      }

      const second = await explainIssue(record, {
        modelId: "gemini-test",
        systemPrompt: "test",
        cache,
        generateContent: async () => {
          calls += 1;
          return { text: JSON.stringify(responsePayload) };
        },
      });

      expect(second.status).toBe("ok");
      if (second.status === "ok") {
        expect(second.cached).toBe(true);
      }
    }

    expect(calls).toBe(3);
  });

  it("rejects and regenerates once when output contains banned words or invented numbers", async () => {
    const cache = makeMemoryCache<ExplanationOutput>();
    let calls = 0;

    const outcome = await explainIssue(SAMPLE_RECORDS[0], {
      modelId: "gemini-test",
      systemPrompt: "test",
      cache,
      generateContent: async () => {
        calls += 1;
        if (calls === 1) {
          return {
            text: JSON.stringify({
              summary: "This is not customs approved because 40 != 999.",
              why_it_matters: "It is not compliant.",
              suggested_action: "Check packing_list.",
            }),
          };
        }
        return {
          text: JSON.stringify({
            summary: "commercial_invoice lists 40 while packing_list lists 45.",
            why_it_matters: "Conflicting package counts between documents need verification.",
            suggested_action: "Verify packing_list page 1.",
          }),
        };
      },
    });

    expect(calls).toBe(2);
    expect(outcome.status).toBe("ok");
  });

  it("returns failed when regenerated output still violates post-checks", async () => {
    const cache = makeMemoryCache<EmailDraftOutput>();
    let calls = 0;

    const outcome = await draftEmail(SAMPLE_RECORDS[0], "forwarder", {
      modelId: "gemini-test",
      systemPrompt: "test",
      cache,
      generateContent: async () => {
        calls += 1;
        return {
          text: JSON.stringify({
            subject: "Package count check",
            body: "Please confirm 40 vs 45 so clearance is guaranteed.",
          }),
        };
      },
    });

    expect(calls).toBe(2);
    expect(outcome.status).toBe("failed");
  });

  it("drafts email with recipient role and retries 429 with backoff", async () => {
    const cache = makeMemoryCache<EmailDraftOutput>();
    let calls = 0;

    const outcome = await draftEmail(SAMPLE_RECORDS[1], "warehouse_manager", {
      modelId: "gemini-test",
      systemPrompt: "test",
      cache,
      baseBackoffMs: 1,
      generateContent: async () => {
        calls += 1;
        if (calls === 1) {
          const err = new Error("429 rate limit") as Error & { status: number };
          err.status = 429;
          throw err;
        }
        return {
          text: JSON.stringify({
            subject: "Net weight confirmation needed",
            body: "Hello, commercial_invoice (page 1) shows 1000 while bill_of_lading (page 2) shows 1120. Please confirm the correct value or send a corrected document. Thanks.",
          }),
        };
      },
    });

    expect(calls).toBe(2);
    expect(outcome.status).toBe("ok");
    if (outcome.status === "ok") {
      expect(outcome.data.subject).toContain("Net weight");
    }
  });
});

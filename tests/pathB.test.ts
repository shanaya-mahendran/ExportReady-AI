import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parsePathBText } from "../src/lib/extract/pathB";

const fixture = (name: string) => fs.readFileSync(path.join(__dirname, "fixtures", name), "utf8");

const facts = (text: string) => {
  const claims = parsePathBText([{ page: 1, text }]);
  return Object.fromEntries(claims.map((claim) => [claim.fact, claim]));
};

describe("Path B deterministic parsers", () => {
  it("finds invoice number, quantity, and weights in clean text", () => {
    const claims = facts(fixture("invoice-clean.txt"));
    expect(claims.invoice_number?.value).toBe("SL-EXP-2026-1001");
    expect(claims.quantity?.value).toBe(1034);
    expect(claims.total_value?.value).toBe(7811.72);
  });

  it("handles messy labels and formatted numbers", () => {
    const claims = facts(fixture("packing-messy.txt"));
    expect(claims.invoice_number?.value).toBe("SL-EXP-2026-1002");
    expect(claims.quantity?.value).toBe(1250);
    expect(claims.package_count?.value).toBe(50);
    expect(claims.net_weight_kg?.value).toBe(1250.5);
    expect(claims.gross_weight_kg?.value).toBe(1320.75);
  });

  it("handles bill-of-lading variants without guessing", () => {
    const claims = facts(fixture("bl-messy.txt"));
    expect(claims.invoice_number?.value).toBe("SL-EXP-2026-1003");
    expect(claims.package_count?.value).toBe(44);
    expect(claims.net_weight_kg?.value).toBe(1380);
    expect(claims.gross_weight_kg?.value).toBe(1420);
  });

  it("does not invent a quantity or weight from uncertain text", () => {
    const claims = facts("Cargo details available upon request");
    expect(claims.quantity).toBeUndefined();
    expect(claims.net_weight_kg).toBeUndefined();
  });
});

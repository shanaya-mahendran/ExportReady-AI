import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { extractDocument, extractionToClaims } from "../src/lib/ai/gemini";

async function main() {
  const envLocalPath = path.resolve(process.cwd(), ".env.local");
  if (existsSync(envLocalPath) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envLocalPath);
  }

  const pdfArg = process.argv[2];
  if (!pdfArg) {
    console.error("Usage: node scripts/extract-one.ts <path-to-pdf>");
    process.exit(1);
  }

  const pdfPath = path.resolve(process.cwd(), pdfArg);
  const pdfBytes = await readFile(pdfPath);
  const outcome = await extractDocument(pdfBytes, "application/pdf");

  if (outcome.status === "failed") {
    console.error(JSON.stringify({ status: "failed", error: outcome.error }, null, 2));
    process.exit(1);
  }

  const claims = extractionToClaims(outcome.data, outcome.model_id);
  console.log(
    JSON.stringify(
      {
        status: "ok",
        document_type: outcome.data.document_type,
        model_id: outcome.model_id,
        cached: outcome.cached,
        claims,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});

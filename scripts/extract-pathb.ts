import fs from "node:fs/promises";
import path from "node:path";
import { extractPathB } from "../src/lib/extract/pathB";

async function main() {
  const pdfPath = process.argv[2];
  if (!pdfPath) {
    console.error("Usage: npm run extract:pathb -- <pdf-path>");
    process.exit(1);
  }

  const absolutePath = path.resolve(pdfPath);
  const pdfBytes = new Uint8Array(await fs.readFile(absolutePath));
  const claims = await extractPathB(pdfBytes);
  console.log(JSON.stringify(claims, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});

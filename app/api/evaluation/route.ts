import { NextRequest, NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { getServerContext } from "../../../src/lib/db/server";
import { errorResponse } from "../../../src/lib/api/handler";

/**
 * The recorded evaluation output. It is a file written by `npm run eval`,
 * so the page shows exactly what the last run produced, or says it is missing.
 */
export async function GET(request: NextRequest) {
  try {
    const context = await getServerContext(request);
    const file = path.resolve(process.cwd(), "eval/out/results.md");
    try {
      const text = await readFile(file, "utf8");
      return NextResponse.json({ role: context.role, available: true, text });
    } catch {
      return NextResponse.json({
        role: context.role,
        available: false,
        text: "",
        hint: "No evaluation output yet. Run `npm run eval`.",
      });
    }
  } catch (error) {
    return errorResponse(error);
  }
}

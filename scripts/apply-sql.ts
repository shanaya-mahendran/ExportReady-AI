/**
 * Runs one SQL file against the development database.
 *
 *   SUPABASE_DB_URL="postgresql://..." npx tsx scripts/apply-sql.ts supabase/schema.sql
 *
 * The URL is read from the environment and is never printed.
 * Refuses to run without an explicit --yes.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import "./load-env";

async function main(): Promise<void> {
  const file = process.argv[2];
  if (!file) {
    console.error("Usage: npx tsx scripts/apply-sql.ts <file.sql> --yes");
    process.exit(1);
  }
  if (!process.argv.includes("--yes")) {
    console.error("Refusing to run without --yes.");
    process.exit(1);
  }

  const url = process.env.SUPABASE_DB_URL?.trim();
  if (!url) {
    console.error("SUPABASE_DB_URL is not set.");
    process.exit(1);
  }

  let host = "unparsable";
  try {
    host = new URL(url).host;
  } catch {
    console.error("SUPABASE_DB_URL is not a valid URL.");
    process.exit(1);
  }
  console.log(`Database host: ${host}`);

  const sql = readFileSync(path.resolve(process.cwd(), file), "utf8");
  console.log(`Running ${file} (${sql.length} characters)…`);

  const { Client } = await import("pg");
  const client = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });

  try {
    await client.connect();
    const result = await client.query(sql);
    console.log("Done. No error was returned.");

    // Print rows for SELECT statements so a check query is useful.
    const resultList = Array.isArray(result) ? result : [result];
    for (const item of resultList) {
      if (item?.rows?.length) {
        console.log(JSON.stringify(item.rows, null, 2));
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const position = (error as { position?: string }).position;
    console.error(`FAILED: ${message}`);
    if (position) {
      const offset = Number(position);
      const before = sql.slice(0, offset);
      const line = before.split(/\r?\n/).length;
      console.error(`Near line ${line}.`);
      console.error(sql.split(/\r?\n/)[line - 1]?.slice(0, 200) ?? "");
    }
    process.exitCode = 1;
  } finally {
    await client.end().catch(() => undefined);
  }
}

void main();

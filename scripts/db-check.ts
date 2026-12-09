/**
 * Database readiness check.
 *
 * Prints the project host, then a pass or fail table for:
 *   - every expected table
 *   - row-level security on every table with organisation data
 *   - the private storage bucket
 *
 * It never prints a key. Run it only against a development project:
 *
 *   npx tsx scripts/db-check.ts --yes
 */

import "./load-env";
import { createClient } from "@supabase/supabase-js";

const EXPECTED_TABLES = [
  "organisations",
  "profiles",
  "shipments",
  "shipment_parties",
  "documents",
  "claims",
  "check_runs",
  "checks",
  "issues",
  "tasks",
  "approvals",
  "email_drafts",
  "checklist_items",
  "buyer_aliases",
  "handoff_links",
  "deletion_requests",
  "security_events",
  "audit_events",
  "ai_cache",
];

const ORG_TABLES = EXPECTED_TABLES.filter((table) => table !== "ai_cache");

interface Row {
  check: string;
  result: "PASS" | "FAIL" | "SKIP";
  detail: string;
}

const rows: Row[] = [];

function add(check: string, result: Row["result"], detail: string): void {
  rows.push({ check, result, detail });
}

async function main(): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!url || !serviceKey) {
    console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set.");
    process.exit(1);
  }

  let host = "unparsable";
  try {
    host = new URL(url).host;
  } catch {
    console.error("NEXT_PUBLIC_SUPABASE_URL is not a valid URL.");
    process.exit(1);
  }

  console.log(`Supabase project host: ${host}`);
  console.log("Confirm this is your development project before you continue.");
  console.log("Nothing is written by this script.\n");

  if (!process.argv.includes("--yes")) {
    console.error("Refusing to continue without --yes.");
    process.exit(1);
  }

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const anon = anonKey
    ? createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
    : null;

  const existing = new Set<string>();
  for (const table of EXPECTED_TABLES) {
    // A real select is needed: a head-only request does not report a missing table.
    const { error } = await service.from(table).select("*").limit(1);
    if (error) {
      add(`table ${table}`, "FAIL", `${error.code ?? "error"}: ${error.message}`);
    } else {
      existing.add(table);
      add(`table ${table}`, "PASS", "exists");
    }
  }

  if (!anon) {
    add("row-level security", "SKIP", "NEXT_PUBLIC_SUPABASE_ANON_KEY is not set");
  } else {
    for (const table of ORG_TABLES) {
      if (!existing.has(table)) {
        add(`rls ${table}`, "SKIP", "table is missing");
        continue;
      }
      const { data, error } = await anon.from(table).select("*").limit(1);
      if (error) {
        add(`rls ${table}`, "PASS", `anonymous read refused (${error.code ?? "error"})`);
      } else if ((data ?? []).length === 0) {
        add(`rls ${table}`, "PASS", "anonymous read returns no rows");
      } else {
        add(`rls ${table}`, "FAIL", "anonymous read returned rows: row-level security is not protecting this table");
      }
    }
  }

  const buckets = await service.storage.listBuckets();
  if (buckets.error) {
    add("storage bucket documents", "FAIL", buckets.error.message);
  } else {
    const bucket = (buckets.data ?? []).find((item) => item.name === "documents");
    if (!bucket) {
      add("storage bucket documents", "FAIL", "bucket not found");
    } else if (bucket.public) {
      add("storage bucket documents", "FAIL", "bucket is public; it must be private");
    } else {
      add("storage bucket documents", "PASS", "exists and is private");
    }
  }

  const width = Math.max(...rows.map((row) => row.check.length));
  console.log(`${"CHECK".padEnd(width)}  RESULT  DETAIL`);
  for (const row of rows) {
    console.log(`${row.check.padEnd(width)}  ${row.result.padEnd(6)}  ${row.detail}`);
  }

  const failed = rows.filter((row) => row.result === "FAIL");
  const skipped = rows.filter((row) => row.result === "SKIP");
  const ok = rows.filter((row) => row.result === "PASS");
  console.log(`\n${ok.length} passed, ${failed.length} failed, ${skipped.length} skipped.`);
  if (failed.length > 0) process.exit(1);
}

void main();

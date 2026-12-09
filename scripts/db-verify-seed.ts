/**
 * Prints the seeded rows and the policy count. Writes nothing.
 * Run: npx tsx scripts/db-verify-seed.ts
 */

import "./load-env";

async function main(): Promise<void> {
  const url = process.env.SUPABASE_DB_URL?.trim();
  if (!url) {
    console.error("SUPABASE_DB_URL is not set.");
    process.exit(1);
  }

  const { Client } = await import("pg");
  const client = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  await client.connect();

  try {
    const orgs = await client.query("select count(*)::int as n from public.organisations");
    const profiles = await client.query("select role, count(*)::int as n from public.profiles group by role order by role");
    const shipments = await client.query("select shipment_reference, status from public.shipments order by shipment_reference");
    const policies = await client.query(
      "select count(*)::int as n from pg_policies where schemaname in ('public','storage')",
    );
    const rls = await client.query(
      "select count(*)::int as total, count(*) filter (where relrowsecurity)::int as enabled from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relname in (select tablename from pg_tables where schemaname='public')",
    );
    const buckets = await client.query("select id, public from storage.buckets order by id");
    const users = await client.query("select email from auth.users order by email");

    console.log("organisations:", orgs.rows[0].n);
    console.log("profiles by role:", JSON.stringify(profiles.rows));
    console.log("shipments:", JSON.stringify(shipments.rows));
    console.log("auth users:", JSON.stringify(users.rows));
    console.log("policies:", policies.rows[0].n);
    console.log("public tables with RLS:", `${rls.rows[0].enabled}/${rls.rows[0].total}`);
    console.log("buckets:", JSON.stringify(buckets.rows));
  } finally {
    await client.end().catch(() => undefined);
  }
}

void main();

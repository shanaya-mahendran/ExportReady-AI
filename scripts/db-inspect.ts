import "./load-env";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const anon = createClient(url, anonKey, { auth: { persistSession: false } });

async function main() {
  console.log("host:", new URL(url).host);

  for (const [table, column] of [
    ["issues", "rule_code"],
    ["issues", "values_compared"],
    ["issues", "waiver_reason"],
    ["documents", "replaces_id"],
    ["documents", "doc_type_confirmed"],
    ["claims", "confirmed_at"],
    ["shipments", "profile"],
    ["check_runs", "run_number"],
  ] as const) {
    const { error } = await service.from(table).select(column).limit(1);
    console.log(`column ${table}.${column}:`, error ? `MISSING (${error.code}: ${error.message})` : "present");
  }

  const anonRead = await anon.from("shipments").select("*").limit(1);
  console.log("anon read shipments:", anonRead.error ? `${anonRead.error.code} ${anonRead.error.message}` : `rows=${anonRead.data?.length}`);

  const buckets = await service.storage.listBuckets();
  console.log("buckets:", buckets.error ? buckets.error.message : JSON.stringify((buckets.data ?? []).map((b) => ({ name: b.name, public: b.public }))));

  const profiles = await service.from("profiles").select("id,role,organisation_id").limit(5);
  console.log("profiles:", profiles.error ? profiles.error.message : `${profiles.data?.length} row(s)`);

  const shipments = await service.from("shipments").select("id,shipment_reference,status").limit(5);
  console.log("shipments:", shipments.error ? shipments.error.message : JSON.stringify(shipments.data));
}

void main();

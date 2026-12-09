// Prints the state of the AI paths. No secrets are printed.
import { readFileSync } from "node:fs";
import { Client } from "pg";

function envFile(): Record<string, string> {
  try {
    const text = readFileSync(".env.local", "utf8");
    const out: Record<string, string> = {};
    for (const line of text.split("\n")) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (match) out[match[1]] = match[2].replace(/^["']|["']$/g, "");
    }
    return out;
  } catch {
    return {};
  }
}

async function main() {
  const env = { ...envFile(), ...process.env };
  console.log("GEMINI_API_KEY set:", Boolean(env.GEMINI_API_KEY && env.GEMINI_API_KEY.trim()));
  console.log("GEMINI_MODEL_ID:", env.GEMINI_MODEL_ID?.trim() || "(not set)");

  try {
    const cfg = JSON.parse(readFileSync("config/model.json", "utf8"));
    console.log("config/model.json:", JSON.stringify(cfg));
  } catch {
    console.log("config/model.json: missing");
  }

  const client = new Client({ connectionString: env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
  await client.connect();

  const claims = await client.query(
    `select path, count(*)::int as n from public.claims group by path order by path`,
  );
  console.log("claims by path:", claims.rows);

  const issues = await client.query(
    `select explanation_source, count(*)::int as n from public.issues group by explanation_source`,
  );
  console.log("issues by explanation source:", issues.rows);

  const docs = await client.query(
    `select processing_status, count(*)::int as n from public.documents group by processing_status`,
  );
  console.log("documents by status:", docs.rows);

  const demo = await client.query(
    `select s.id, s.shipment_reference, s.status,
            (select count(*)::int from public.claims c where c.shipment_id = s.id and c.path = 'A') as claims_a,
            (select count(*)::int from public.claims c where c.shipment_id = s.id and c.path = 'B') as claims_b,
            (select count(*)::int from public.issues i where i.shipment_id = s.id and i.status = 'open') as open_issues
     from public.shipments s where s.shipment_reference = 'DEMO-2026-001'`,
  );
  console.log("demo shipment:", demo.rows);

  const emails = await client.query(`select count(*)::int as n from public.email_drafts`);
  console.log("email drafts:", emails.rows);

  await client.end();
}

void main();

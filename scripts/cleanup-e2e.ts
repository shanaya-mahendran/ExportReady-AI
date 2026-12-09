/**
 * Removes the shipments that the end-to-end runs left behind.
 * Synthetic test data only. Run: npx tsx scripts/cleanup-e2e.ts --yes
 */

import "./load-env";
import { createClient } from "@supabase/supabase-js";

async function main(): Promise<void> {
  if (!process.argv.includes("--yes")) {
    console.error("Refusing to run without --yes.");
    process.exit(1);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!.trim();
  console.log(`Supabase host: ${new URL(url).host}`);

  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: shipments, error } = await supabase
    .from("shipments")
    .select("id,shipment_reference")
    .like("shipment_reference", "E2E-%");
  if (error) throw new Error(error.message);

  if (!shipments || shipments.length === 0) {
    console.log("Nothing to remove.");
    return;
  }

  for (const shipment of shipments) {
    const { data: documents } = await supabase
      .from("documents")
      .select("storage_path")
      .eq("shipment_id", shipment.id);
    const paths = (documents ?? []).map((document) => document.storage_path);
    if (paths.length > 0) {
      const removed = await supabase.storage.from("documents").remove(paths);
      if (removed.error) console.error(`storage: ${removed.error.message}`);
    }
    const deleted = await supabase.from("shipments").delete().eq("id", shipment.id);
    if (deleted.error) console.error(`shipment ${shipment.id}: ${deleted.error.message}`);
    else console.log(`Removed ${shipment.shipment_reference} (${shipment.id})`);
  }

  console.log(`Done. ${shipments.length} shipment(s) removed.`);
}

void main();

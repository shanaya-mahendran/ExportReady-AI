// Reads the demo shipment documents again, so Path A (Gemini) and the AI
// explanations run. Prints one line per document.
import "./load-env";
import { createServiceClient } from "../src/lib/db/server";
import { processDocument } from "../src/lib/pipeline";

async function main() {
  const supabase = createServiceClient();

  const { data: shipment, error: shipmentError } = await supabase
    .from("shipments")
    .select("id,organisation_id,shipment_reference")
    .eq("shipment_reference", "DEMO-2026-001")
    .maybeSingle();
  if (shipmentError) throw new Error(shipmentError.message);
  if (!shipment) throw new Error("Demo shipment not found");

  const { data: documents, error } = await supabase
    .from("documents")
    .select("id,organisation_id,shipment_id,storage_path,doc_type,sha256")
    .eq("shipment_id", shipment.id)
    .eq("superseded", false);
  if (error) throw new Error(error.message);

  for (const document of documents ?? []) {
    const result = await processDocument(supabase, document);
    console.log(
      `${document.doc_type}: ${result.status}, ${result.claimCount} claims${result.error ? `, ${result.error}` : ""}`,
    );
  }

  const { data: claims } = await supabase
    .from("claims")
    .select("path")
    .eq("shipment_id", shipment.id);
  const byPath = (claims ?? []).reduce<Record<string, number>>((acc, row) => {
    acc[row.path] = (acc[row.path] ?? 0) + 1;
    return acc;
  }, {});
  console.log("claims by path:", byPath);

  const { data: issues } = await supabase
    .from("issues")
    .select("rule_code,status,explanation_source,explanation")
    .eq("shipment_id", shipment.id);
  for (const issue of issues ?? []) {
    console.log(
      `${issue.rule_code} [${issue.status}] source=${issue.explanation_source}: ${(issue.explanation ?? "").slice(0, 140)}`,
    );
  }
}

void main();

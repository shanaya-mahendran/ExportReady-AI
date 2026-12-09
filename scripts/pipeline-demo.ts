import fs from "node:fs/promises";

const baseUrl = process.env.EXPORTREADY_BASE_URL ?? "http://localhost:3000";

async function main() {
  const shipmentResponse = await fetch(`${baseUrl}/api/shipments`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      shipment_reference: "SYN-DEMO-001",
      buyer_name: "Synthetic Buyer Ltd",
      product_description: "Ceylon Tea",
      quantity: 100,
      currency: "USD",
      destination: "Synthetic Port",
      incoterm: "FOB",
      transport_mode: "Sea Freight",
    }),
  });
  const shipmentPayload = await shipmentResponse.json();
  if (!shipmentResponse.ok) throw new Error(JSON.stringify(shipmentPayload));

  const shipmentId = shipmentPayload.shipment.id as string;
  const documentPath = "synthetic/out/PACK-001/commercial_invoice.pdf";
  const bytes = await fs.readFile(documentPath);
  const form = new FormData();
  form.set("file", new Blob([bytes], { type: "application/pdf" }), "commercial_invoice.pdf");
  form.set("doc_type", "invoice");

  const documentResponse = await fetch(`${baseUrl}/api/shipments/${shipmentId}/documents`, {
    method: "POST",
    body: form,
  });
  const documentPayload = await documentResponse.json();
  if (!documentResponse.ok) throw new Error(JSON.stringify(documentPayload));

  const detailResponse = await fetch(`${baseUrl}/api/shipments/${shipmentId}`);
  const detail = await detailResponse.json();
  if (!detailResponse.ok) throw new Error(JSON.stringify(detail));

  console.log(JSON.stringify({
    shipmentId,
    documentId: documentPayload.document.id,
    processing: documentPayload.processing,
    claimCount: detail.claims?.length ?? 0,
    checkCount: detail.checks?.length ?? 0,
    issueCount: detail.issues?.length ?? 0,
  }, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});

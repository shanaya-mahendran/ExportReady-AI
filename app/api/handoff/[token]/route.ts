import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServiceClient } from "../../../../src/lib/db/server";
import { errorResponse } from "../../../../src/lib/api/handler";

/**
 * Public hand-off view. The token is the only credential, so the link is
 * time-limited and can be revoked. It returns signed links to the current
 * document versions and the readiness report.
 */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = z.object({ token: z.string().min(20).max(200) }).parse(await params);
    const supabase = createServiceClient();

    const { data: link, error } = await supabase
      .from("handoff_links")
      .select("*")
      .eq("token", token)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!link) return NextResponse.json({ error: "This link is not valid." }, { status: 404 });
    if (link.revoked_at) return NextResponse.json({ error: "This link was revoked." }, { status: 410 });
    if (new Date(link.expires_at).getTime() < Date.now()) {
      return NextResponse.json({ error: "This link has expired." }, { status: 410 });
    }

    const { data: shipment, error: shipmentError } = await supabase
      .from("shipments")
      .select("*")
      .eq("id", link.shipment_id)
      .eq("organisation_id", link.organisation_id)
      .maybeSingle();
    if (shipmentError) throw new Error(shipmentError.message);
    if (!shipment) return NextResponse.json({ error: "Shipment not found." }, { status: 404 });

    const { data: documents, error: documentsError } = await supabase
      .from("documents")
      .select("id,doc_type,version,superseded,page_count,sha256,storage_path,created_at")
      .eq("shipment_id", shipment.id)
      .eq("organisation_id", link.organisation_id)
      .eq("superseded", false)
      .order("doc_type");
    if (documentsError) throw new Error(documentsError.message);

    const changedAfterApproval = Boolean(
      shipment.approved_at &&
        (documents ?? []).some(
          (document) => new Date(document.created_at).getTime() > new Date(shipment.approved_at).getTime(),
        ),
    );

    const withLinks = await Promise.all(
      (documents ?? []).map(async (document, index) => {
        const signed = await supabase.storage
          .from("documents")
          .createSignedUrl(document.storage_path, 60 * 30);
        return {
          index: index + 1,
          id: document.id,
          doc_type: document.doc_type,
          version: document.version,
          page_count: document.page_count,
          sha256: document.sha256,
          url: signed.data?.signedUrl ?? null,
        };
      }),
    );

    return NextResponse.json({
      shipment: {
        id: shipment.id,
        shipment_reference: shipment.shipment_reference,
        status: shipment.status,
        approved_at: shipment.approved_at,
      },
      documents: withLinks,
      changedAfterApproval,
      expiresAt: link.expires_at,
      label: "Internal document-readiness check",
      disclaimer:
        "Prepared by the exporter. Not customs approval or legal advice. Verify requirements with your broker.",
    });
  } catch (error) {
    return errorResponse(error);
  }
}

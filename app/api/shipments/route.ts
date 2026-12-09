import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerContext } from "../../../src/lib/db/server";
import { errorResponse, requirePermission, writeAudit } from "../../../src/lib/api/handler";
import { REQUIRED_DOCUMENTS } from "../../../src/lib/rules/gates";

const createShipmentSchema = z.object({
  shipment_reference: z.string().trim().min(1).max(60),
  buyer_name: z.string().trim().min(1).max(200).optional(),
  exporter_name: z.string().trim().min(1).max(200).optional(),
  product_description: z.string().trim().min(1).max(300).optional(),
  quantity: z.number().finite().nonnegative().optional(),
  quantity_unit: z.string().trim().max(20).optional(),
  currency: z.string().trim().length(3).optional(),
  destination: z.string().trim().min(1).max(200).optional(),
  incoterm: z.string().trim().min(1).max(10).optional(),
  transport_mode: z.string().trim().min(1).max(40).optional(),
  export_window_start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const body = createShipmentSchema.parse(await request.json());
    const context = await getServerContext(request);
    requirePermission(context, "shipment.create");

    const { data: shipment, error } = await context.supabase
      .from("shipments")
      .insert({
        organisation_id: context.organisationId,
        shipment_reference: body.shipment_reference,
        status: "draft",
        profile: {
          product_description: body.product_description ?? null,
          quantity: body.quantity ?? null,
          quantity_unit: body.quantity_unit ?? null,
          currency: body.currency ?? null,
          destination: body.destination ?? null,
          incoterm: body.incoterm ?? null,
          transport_mode: body.transport_mode ?? null,
        },
        export_window_start: body.export_window_start ?? null,
        created_by: context.userId,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);

    const partyRows = [];
    if (body.buyer_name) {
      partyRows.push({
        organisation_id: context.organisationId,
        shipment_id: shipment.id,
        party_type: "buyer",
        legal_name: body.buyer_name,
      });
    }
    if (body.exporter_name) {
      partyRows.push({
        organisation_id: context.organisationId,
        shipment_id: shipment.id,
        party_type: "exporter",
        legal_name: body.exporter_name,
      });
    }
    if (body.destination) {
      partyRows.push({
        organisation_id: context.organisationId,
        shipment_id: shipment.id,
        party_type: "consignee",
        address: body.destination,
      });
    }
    if (partyRows.length > 0) {
      const { error: partyError } = await context.supabase.from("shipment_parties").insert(partyRows);
      if (partyError) throw new Error(partyError.message);
    }

    const checklistRows = REQUIRED_DOCUMENTS.map((docType) => ({
      organisation_id: context.organisationId,
      shipment_id: shipment.id,
      doc_type: docType,
      required: true,
      present: false,
    }));
    const { error: checklistError } = await context.supabase
      .from("checklist_items")
      .insert(checklistRows);
    if (checklistError) throw new Error(checklistError.message);

    await writeAudit(context, {
      action: "shipment.created",
      entity: "shipments",
      entityId: shipment.id,
      after: { shipment_reference: shipment.shipment_reference, status: shipment.status },
    });

    return NextResponse.json({ shipment }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function GET(request: NextRequest) {
  try {
    const context = await getServerContext(request);
    const [shipments, parties] = await Promise.all([
      context.supabase
        .from("shipments")
        .select("*")
        .eq("organisation_id", context.organisationId)
        .order("created_at", { ascending: false }),
      context.supabase
        .from("shipment_parties")
        .select("shipment_id,party_type,legal_name")
        .eq("organisation_id", context.organisationId),
    ]);
    if (shipments.error) throw new Error(shipments.error.message);
    if (parties.error) throw new Error(parties.error.message);
    return NextResponse.json({ shipments: shipments.data ?? [], parties: parties.data ?? [], role: context.role });
  } catch (error) {
    return errorResponse(error);
  }
}

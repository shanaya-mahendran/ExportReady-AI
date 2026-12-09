import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createHash } from "node:crypto";
import { getServerContext } from "../../../../../src/lib/db/server";
import { errorResponse, requirePermission, writeAudit } from "../../../../../src/lib/api/handler";
import { processDocument } from "../../../../../src/lib/pipeline";
import { statusAfterNewDocumentVersion, type ShipmentStatus } from "../../../../../src/lib/workflow/state";

const docTypeSchema = z.enum([
  "invoice",
  "packing_list",
  "bill_of_lading",
  "air_waybill",
  "purchase_order",
  "certificate",
  "unknown",
]);

const MAX_BYTES = 15 * 1024 * 1024;

export const maxDuration = 60;

function inferDocType(fileName: string): z.infer<typeof docTypeSchema> {
  const name = fileName.toLowerCase();
  if (name.includes("invoice")) return "invoice";
  if (name.includes("packing") || name.includes("packlist")) return "packing_list";
  if (name.includes("bill") || name.includes("lading") || name.includes("bol")) return "bill_of_lading";
  if (name.includes("airway") || name.includes("awb")) return "air_waybill";
  if (name.includes("purchase") || name.includes("_po") || name.includes("-po")) return "purchase_order";
  if (name.includes("certificate") || name.includes("cert")) return "certificate";
  return "unknown";
}

/** Checks the first bytes so a renamed file cannot pass as a PDF or an image. */
function looksLikeDeclaredType(bytes: Uint8Array, mimeType: string): boolean {
  const startsWith = (signature: number[]) =>
    signature.every((byte, index) => bytes[index] === byte);

  if (mimeType === "application/pdf") {
    return startsWith([0x25, 0x50, 0x44, 0x46]); // %PDF
  }
  if (mimeType === "image/png") {
    return startsWith([0x89, 0x50, 0x4e, 0x47]);
  }
  if (mimeType === "image/jpeg" || mimeType === "image/jpg") {
    return startsWith([0xff, 0xd8, 0xff]);
  }
  return false;
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = z.object({ id: z.string().uuid() }).parse(await params);
    const context = await getServerContext(request);
    requirePermission(context, "document.upload");

    const { data: shipment, error: shipmentError } = await context.supabase
      .from("shipments")
      .select("id,status")
      .eq("id", id)
      .eq("organisation_id", context.organisationId)
      .maybeSingle();
    if (shipmentError) throw new Error(shipmentError.message);
    if (!shipment) return NextResponse.json({ error: "Shipment not found" }, { status: 404 });

    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new Error("A file field named 'file' is required");

    if (file.size === 0) throw new Error("The file is empty.");
    if (file.size > MAX_BYTES) {
      throw new Error(`The file is larger than ${MAX_BYTES / (1024 * 1024)} MB.`);
    }

    const mimeType = file.type || "application/octet-stream";
    if (!["application/pdf", "image/png", "image/jpeg"].includes(mimeType)) {
      throw new Error("Only PDF, PNG and JPEG files are accepted.");
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!looksLikeDeclaredType(bytes, mimeType)) {
      throw new Error("The file content does not match its type. It may be corrupt or renamed.");
    }

    const sha256 = createHash("sha256").update(bytes).digest("hex");

    const existing = await context.supabase
      .from("documents")
      .select("id,version")
      .eq("organisation_id", context.organisationId)
      .eq("shipment_id", id)
      .eq("sha256", sha256)
      .maybeSingle();
    if (existing.data) {
      return NextResponse.json(
        { document: existing.data, duplicate: true, message: "This file is already in the shipment." },
        { status: 200 },
      );
    }

    const requestedType = form.get("doc_type")?.toString();
    const docType = requestedType ? docTypeSchema.parse(requestedType) : inferDocType(file.name);
    const replacesId = form.get("replaces_id")?.toString() || null;

    let version = 1;
    let previous: { id: string; version: number; doc_type: string } | null = null;

    if (replacesId) {
      const { data: target, error: targetError } = await context.supabase
        .from("documents")
        .select("id,version,doc_type")
        .eq("id", replacesId)
        .eq("shipment_id", id)
        .eq("organisation_id", context.organisationId)
        .maybeSingle();
      if (targetError) throw new Error(targetError.message);
      if (!target) throw new Error("The document you are replacing was not found.");
      previous = target;
      version = target.version + 1;
    } else {
      const { data: latest, error: latestError } = await context.supabase
        .from("documents")
        .select("id,version,doc_type")
        .eq("shipment_id", id)
        .eq("organisation_id", context.organisationId)
        .eq("doc_type", docType)
        .eq("superseded", false)
        .order("version", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (latestError) throw new Error(latestError.message);
      if (latest) {
        previous = latest;
        version = latest.version + 1;
      }
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const storagePath = `${context.organisationId}/${id}/${sha256}-${safeName}`;
    const upload = await context.supabase.storage.from("documents").upload(storagePath, bytes, {
      contentType: mimeType,
      upsert: false,
    });
    if (upload.error) throw new Error(upload.error.message);

    const { data: document, error } = await context.supabase
      .from("documents")
      .insert({
        organisation_id: context.organisationId,
        shipment_id: id,
        storage_path: storagePath,
        doc_type: docType,
        doc_type_suggested: inferDocType(file.name),
        doc_type_confirmed: false,
        version,
        replaces_id: previous?.id ?? null,
        superseded: false,
        page_count: null,
        sha256,
        processing_status: "uploaded",
        created_by: context.userId,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);

    if (previous) {
      await context.supabase
        .from("documents")
        .update({ superseded: true })
        .eq("id", previous.id)
        .eq("organisation_id", context.organisationId);

      // A new version invalidates the claims and approvals of the old one.
      await context.supabase
        .from("claims")
        .delete()
        .eq("document_id", previous.id)
        .eq("organisation_id", context.organisationId);

      const nextStatus = statusAfterNewDocumentVersion(shipment.status as ShipmentStatus);
      await context.supabase
        .from("shipments")
        .update({ status: nextStatus, approved_at: null })
        .eq("id", id)
        .eq("organisation_id", context.organisationId);
    }

    await writeAudit(context, {
      action: previous ? "document.version_added" : "document.uploaded",
      entity: "documents",
      entityId: document.id,
      after: {
        doc_type: docType,
        version,
        sha256,
        replaces_id: previous?.id ?? null,
      },
    });

    const processing = await processDocument(context.supabase, {
      id: document.id,
      organisation_id: context.organisationId,
      shipment_id: id,
      storage_path: storagePath,
      doc_type: docType,
      sha256,
    });

    return NextResponse.json({ document, processing, version }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

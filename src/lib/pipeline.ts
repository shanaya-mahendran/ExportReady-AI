import { createHash } from "node:crypto";
import { getModelConfig } from "./config";
import { extractDocument, extractionToClaims } from "./ai/gemini";
import { explainIssue } from "./ai/explain";
import { extractPathB, extractDocumentPages } from "./extract/pathB";
import { canonicalValue, mergeClaims, type LedgerClaim } from "./extract/merge";
import { exportRules, type RuleContext } from "./rules/rules";
import { createDiscrepancyRecord, groupIssues, type RoutingClaim } from "./rules/route";
import { describeDiscrepancy, ruleLabel } from "./rules/describe";
import { detectInstructionLikeText } from "./security/injection";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface PipelineDocument {
  id: string;
  organisation_id: string;
  shipment_id: string;
  storage_path: string;
  doc_type: string;
  sha256: string | null;
  mimeType?: string;
}

export interface PipelineResult {
  documentId: string;
  status: "ready" | "failed";
  claimCount: number;
  error?: string;
}

const documentRanking = [
  "shipment_profile",
  "purchase_order",
  "commercial_invoice",
  "invoice",
  "packing_list",
  "bill_of_lading",
];

export function hasGeminiModel(): boolean {
  try {
    return Boolean(getModelConfig().model.trim());
  } catch {
    return false;
  }
}

export async function processDocument(
  supabase: SupabaseClient,
  document: PipelineDocument,
): Promise<PipelineResult> {
  try {
    await supabase
      .from("documents")
      .update({ processing_status: "reading", processing_error: null })
      .eq("id", document.id)
      .eq("organisation_id", document.organisation_id);

    const download = await supabase.storage.from("documents").download(document.storage_path);
    if (download.error) throw new Error(download.error.message);
    const bytes = new Uint8Array(await download.data.arrayBuffer());

    const mimeType =
      document.mimeType ??
      (document.storage_path.toLowerCase().endsWith(".png")
        ? "image/png"
        : document.storage_path.toLowerCase().endsWith(".jpg") ||
            document.storage_path.toLowerCase().endsWith(".jpeg")
          ? "image/jpeg"
          : "application/pdf");

    const sha256 = createHash("sha256").update(bytes).digest("hex");
    await supabase
      .from("documents")
      .update({ sha256 })
      .eq("id", document.id)
      .eq("organisation_id", document.organisation_id);

    const pages = await extractDocumentPages(bytes, mimeType);
    await supabase
      .from("documents")
      .update({ page_count: pages.length })
      .eq("id", document.id)
      .eq("organisation_id", document.organisation_id);

    // Document text is data. Instruction-like text is logged, never obeyed.
    const findings = pages.flatMap((page) =>
      detectInstructionLikeText(page.text).map((finding) => ({ ...finding, page: page.page })),
    );
    if (findings.length > 0) {
      await supabase.from("security_events").insert(
        findings.map((finding) => ({
          organisation_id: document.organisation_id,
          document_id: document.id,
          kind: "instruction_like_text",
          detail: `Page ${finding.page}: ${finding.id} — ${finding.match}`,
        })),
      );
    }

    const pathB = await extractPathB(bytes, mimeType);
    const claimsB: LedgerClaim[] = pathB.map((claim) => ({
      organisation_id: document.organisation_id,
      shipment_id: document.shipment_id,
      document_id: document.id,
      document_type: document.doc_type,
      fact: claim.fact,
      raw_text: claim.raw_text,
      value: claim.value,
      unit: claim.unit,
      page: claim.page,
      snippet: claim.snippet,
      confidence: claim.confidence,
      path: "B",
      model_id: null,
      status: "proposed",
    }));

    let claimsA: LedgerClaim[] = [];
    if (hasGeminiModel()) {
      const outcome = await extractDocument(bytes, mimeType);
      if (outcome.status === "ok") {
        claimsA = extractionToClaims(outcome.data, outcome.model_id, {
          shipment_id: document.shipment_id,
          document_id: document.id,
          organisation_id: document.organisation_id,
        }).map((claim) => ({
          ...claim,
          document_type: document.doc_type,
        }));
      }
    }

    const merged = mergeClaims(claimsA, claimsB);
    const rows = merged.map((claim) => ({
      organisation_id: document.organisation_id,
      shipment_id: document.shipment_id,
      document_id: document.id,
      fact: claim.fact,
      raw_text: claim.raw_text,
      value: claim.value,
      unit: claim.unit,
      page: claim.page,
      snippet: claim.snippet,
      confidence: claim.confidence,
      path: claim.path,
      model_id: claim.model_id,
      status: claim.status,
    }));

    if (rows.length > 0) {
      const { error } = await supabase
        .from("claims")
        .upsert(rows, { onConflict: "document_id,fact,path" });
      if (error) throw new Error(error.message);
    }

    await supabase.from("audit_events").insert({
      organisation_id: document.organisation_id,
      action: "document.processed",
      entity: "documents",
      entity_id: document.id,
      before: null,
      after: { claimCount: rows.length, sha256, pages: pages.length, instructionFindings: findings.length },
    });

    await supabase
      .from("documents")
      .update({ processing_status: "ready", processing_error: null })
      .eq("id", document.id)
      .eq("organisation_id", document.organisation_id);

    await runChecks(supabase, document.shipment_id, document.organisation_id);
    return { documentId: document.id, status: "ready", claimCount: rows.length };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await supabase
      .from("documents")
      .update({ processing_status: "failed", processing_error: message })
      .eq("id", document.id)
      .eq("organisation_id", document.organisation_id);
    return { documentId: document.id, status: "failed", claimCount: 0, error: message };
  }
}

export interface CheckRunSummary {
  runNumber: number;
  checkCount: number;
  issueCount: number;
  newIssues: number;
  resolvedIssues: number;
  reopenedIssues: number;
}

interface ExistingIssue {
  id: string;
  rule_code: string | null;
  status: string;
  severity: string;
  owner: string | null;
  due_at: string | null;
  waiver_reason: string | null;
}

/**
 * Runs every rule and records a check run.
 *
 * Issues are matched by rule code, so an owner, a due date and an override
 * survive a re-run. An issue that was resolved is reopened if the rule fails
 * again. An issue whose rule now passes is resolved automatically.
 */
export async function runChecks(
  supabase: SupabaseClient,
  shipmentId: string,
  organisationId: string,
  actorId: string | null = null,
): Promise<CheckRunSummary> {
  const { data: documents, error: documentsError } = await supabase
    .from("documents")
    .select("id,doc_type,superseded")
    .eq("shipment_id", shipmentId)
    .eq("organisation_id", organisationId);
  if (documentsError) throw new Error(documentsError.message);

  const { data: claimRows, error: claimsError } = await supabase
    .from("claims")
    .select("id,document_id,fact,raw_text,value,unit,page,snippet,confidence,path,model_id,status,confirmed_by")
    .eq("shipment_id", shipmentId)
    .eq("organisation_id", organisationId);
  if (claimsError) throw new Error(claimsError.message);

  const activeDocuments = (documents ?? []).filter((document) => !document.superseded);
  const documentTypes = new Map((documents ?? []).map((document) => [document.id, document.doc_type]));
  const claims: LedgerClaim[] = (claimRows ?? []).map((row) => ({
    id: row.id,
    organisation_id: organisationId,
    shipment_id: shipmentId,
    document_id: row.document_id,
    document_type: documentTypes.get(row.document_id),
    fact: row.fact,
    raw_text: row.raw_text,
    value: row.value,
    unit: row.unit,
    page: row.page,
    snippet: row.snippet,
    confidence: row.confidence,
    path: row.path,
    model_id: row.model_id,
    status: row.status,
    confirmed_by: row.confirmed_by,
  }));

  const canonicalValues: Record<string, unknown> = {};
  const facts = new Set(claims.map((claim) => claim.fact));
  for (const fact of facts) {
    const canonical = canonicalValue(fact, claims, documentRanking);
    if (canonical.value !== null) canonicalValues[fact] = canonical.value;
  }

  const presentDocuments = [...new Set(activeDocuments.map((document) => document.doc_type))];
  const ruleContext: RuleContext = { canonicalValues, claims, presentDocuments };
  const ruleResults = exportRules.map((rule) => ({
    ruleId: rule.id,
    fact: rule.facts[0],
    facts: rule.facts,
    ...rule.comparator(ruleContext),
  }));

  const { data: previousRun } = await supabase
    .from("check_runs")
    .select("run_number")
    .eq("shipment_id", shipmentId)
    .eq("organisation_id", organisationId)
    .order("run_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  const runNumber = (previousRun?.run_number ?? 0) + 1;

  const { data: checkRun, error: runError } = await supabase
    .from("check_runs")
    .insert({
      organisation_id: organisationId,
      shipment_id: shipmentId,
      run_number: runNumber,
      triggered_by: actorId,
    })
    .select("*")
    .single();
  if (runError) throw new Error(runError.message);

  const checkRows = ruleResults.map((check) => ({
    organisation_id: organisationId,
    shipment_id: shipmentId,
    check_run_id: checkRun.id,
    fact: check.fact,
    result: check.status,
    severity: check.severity,
    rule_code: check.ruleId,
    values_compared: check.valuesCompared ?? null,
    explanation: null,
  }));
  const { error: checkError } = await supabase.from("checks").insert(checkRows);
  if (checkError) throw new Error(checkError.message);

  const { data: existingRows, error: existingError } = await supabase
    .from("issues")
    .select("id,rule_code,status,severity,owner,due_at,waiver_reason")
    .eq("shipment_id", shipmentId)
    .eq("organisation_id", organisationId);
  if (existingError) throw new Error(existingError.message);

  const existing = (existingRows ?? []) as ExistingIssue[];
  const byRule = new Map<string, ExistingIssue>();
  for (const issue of existing) {
    if (issue.rule_code) byRule.set(issue.rule_code, issue);
  }

  const groups = groupIssues(ruleResults);
  const failingRules = new Set<string>();
  let newIssues = 0;
  let reopenedIssues = 0;

  const routingClaims: RoutingClaim[] = claims.map((claim) => ({
    fact: claim.fact,
    document_id: claim.document_id,
    document_type: claim.document_type,
    value: claim.value,
    unit: claim.unit,
    page: claim.page,
    status: claim.status,
  }));

  for (const group of groups) {
    const ruleCode = group.ruleIds.join("+");
    failingRules.add(ruleCode);

    const discrepancy = createDiscrepancyRecord({ ...group, canonicalClaim: undefined }, routingClaims);
    const baseExplanation = `${ruleLabel(ruleCode)}: ${describeDiscrepancy(discrepancy)}`;

    let explanation = baseExplanation;
    let explanationSource: "ai" | "rule" = "rule";
    if (hasGeminiModel()) {
      const ai = await explainIssue(discrepancy);
      if (ai.status === "ok") {
        explanation = `${ai.data.summary} ${ai.data.why_it_matters} ${ai.data.suggested_action}`;
        explanationSource = "ai";
      }
    }

    const payload = {
      severity: group.severity,
      facts: group.facts,
      values_compared: discrepancy,
      explanation,
      explanation_source: explanationSource,
      suggested_fix_document: discrepancy.suggested_fix_document,
      check_run_id: checkRun.id,
    };

    const match = byRule.get(ruleCode);
    if (match) {
      const reopen = match.status === "resolved" || match.status === "overridden";
      if (reopen) reopenedIssues += 1;
      const { error } = await supabase
        .from("issues")
        .update({
          ...payload,
          status: reopen ? "open" : match.status,
          ...(reopen ? { resolved_at: null, resolved_by: null, waived_at: null, waived_by: null } : {}),
        })
        .eq("id", match.id)
        .eq("organisation_id", organisationId);
      if (error) throw new Error(error.message);
    } else {
      newIssues += 1;
      const { error } = await supabase.from("issues").insert({
        organisation_id: organisationId,
        shipment_id: shipmentId,
        rule_code: ruleCode,
        status: "open",
        ...payload,
      });
      if (error) throw new Error(error.message);
    }
  }

  let resolvedIssues = 0;
  for (const issue of existing) {
    if (!issue.rule_code) continue;
    if (failingRules.has(issue.rule_code)) continue;
    if (issue.status === "resolved") continue;
    const { error } = await supabase
      .from("issues")
      .update({
        status: "resolved",
        resolved_at: new Date().toISOString(),
        resolved_by: null,
        check_run_id: checkRun.id,
      })
      .eq("id", issue.id)
      .eq("organisation_id", organisationId);
    if (error) throw new Error(error.message);
    resolvedIssues += 1;
  }

  const summary: CheckRunSummary = {
    runNumber,
    checkCount: ruleResults.length,
    issueCount: groups.length,
    newIssues,
    resolvedIssues,
    reopenedIssues,
  };

  await supabase
    .from("check_runs")
    .update({ summary })
    .eq("id", checkRun.id)
    .eq("organisation_id", organisationId);

  await supabase.from("audit_events").insert({
    organisation_id: organisationId,
    actor: actorId,
    action: "shipment.checked",
    entity: "shipments",
    entity_id: shipmentId,
    before: null,
    after: summary,
  });

  return summary;
}


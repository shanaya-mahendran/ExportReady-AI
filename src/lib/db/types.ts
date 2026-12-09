import { z } from "zod";

export const organisationRoleSchema = z.enum(["owner", "documentation", "viewer"]);
export const claimPathSchema = z.enum(["A", "B", "M"]);
export const claimStatusSchema = z.enum([
  "proposed",
  "agreed",
  "disputed",
  "confirmed",
  "corrected",
]);
export const checkResultSchema = z.enum(["pass", "fail", "na", "waived"]);
export const severitySchema = z.enum(["critical", "warning", "info"]);
export const issueStatusSchema = z.enum([
  "open",
  "assigned",
  "awaiting_reply",
  "fixed",
  "closed",
  "waived",
]);
export const taskStatusSchema = z.enum(["open", "in_progress", "done", "cancelled"]);
export const approvalDecisionSchema = z.enum(["approved", "rejected", "pending"]);

export type OrganisationRole = z.infer<typeof organisationRoleSchema>;
export type ClaimPath = z.infer<typeof claimPathSchema>;
export type ClaimStatus = z.infer<typeof claimStatusSchema>;
export type CheckResult = z.infer<typeof checkResultSchema>;
export type Severity = z.infer<typeof severitySchema>;
export type IssueStatus = z.infer<typeof issueStatusSchema>;
export type TaskStatus = z.infer<typeof taskStatusSchema>;
export type ApprovalDecision = z.infer<typeof approvalDecisionSchema>;

export const organisationSchema = z.object({
  id: z.string().uuid(),
  organisation_id: z.string().uuid(),
  name: z.string().min(1),
  created_at: z.string(),
  updated_at: z.string(),
});

export const profileSchema = z.object({
  id: z.string().uuid(),
  organisation_id: z.string().uuid(),
  user_id: z.string().uuid(),
  role: organisationRoleSchema,
  display_name: z.string().nullable().optional(),
  created_at: z.string(),
  updated_at: z.string(),
});

export const shipmentSchema = z.object({
  id: z.string().uuid(),
  organisation_id: z.string().uuid(),
  shipment_reference: z.string().nullable().optional(),
  status: z.string().min(1),
  created_by: z.string().uuid().nullable().optional(),
  created_at: z.string(),
  updated_at: z.string(),
});

export const shipmentPartySchema = z.object({
  id: z.string().uuid(),
  organisation_id: z.string().uuid(),
  shipment_id: z.string().uuid(),
  party_type: z.enum(["exporter", "buyer", "consignee", "carrier", "notifier"]),
  legal_name: z.string().nullable().optional(),
  address: z.string().nullable().optional(),
  country: z.string().nullable().optional(),
  created_at: z.string(),
  updated_at: z.string(),
});

export const documentSchema = z.object({
  id: z.string().uuid(),
  organisation_id: z.string().uuid(),
  shipment_id: z.string().uuid(),
  storage_path: z.string().min(1),
  doc_type: z.string().min(1),
  version: z.number().int().positive(),
  superseded: z.boolean(),
  page_count: z.number().int().nonnegative().nullable().optional(),
  sha256: z.string().nullable().optional(),
  processing_status: z.enum(["uploaded", "reading", "ready", "failed"]).default("uploaded"),
  processing_error: z.string().nullable().optional(),
  created_by: z.string().uuid().nullable().optional(),
  created_at: z.string(),
  updated_at: z.string(),
});

export const claimSchema = z.object({
  id: z.string().uuid(),
  organisation_id: z.string().uuid(),
  shipment_id: z.string().uuid(),
  document_id: z.string().uuid(),
  fact: z.string().min(1),
  raw_text: z.string().nullable().optional(),
  value: z.unknown().nullable().optional(),
  unit: z.string().nullable().optional(),
  page: z.number().int().positive().nullable().optional(),
  snippet: z.string().nullable().optional(),
  confidence: z.number().min(0).max(1).nullable().optional(),
  path: claimPathSchema,
  model_id: z.string().nullable().optional(),
  status: claimStatusSchema,
  confirmed_by: z.string().uuid().nullable().optional(),
  created_at: z.string(),
  updated_at: z.string(),
});

export const checkSchema = z.object({
  id: z.string().uuid(),
  organisation_id: z.string().uuid(),
  shipment_id: z.string().uuid(),
  claim_id: z.string().uuid().nullable().optional(),
  fact: z.string().min(1),
  result: checkResultSchema,
  severity: severitySchema,
  rule_code: z.string().min(1),
  explanation: z.string().nullable().optional(),
  created_at: z.string(),
  updated_at: z.string(),
});

export const issueSchema = z.object({
  id: z.string().uuid(),
  organisation_id: z.string().uuid(),
  shipment_id: z.string().uuid(),
  severity: severitySchema,
  status: issueStatusSchema,
  suggested_fix_document: z.string().nullable().optional(),
  explanation: z.string().nullable().optional(),
  owner: z.string().uuid().nullable().optional(),
  due_at: z.string().nullable().optional(),
  created_at: z.string(),
  updated_at: z.string(),
});

export const taskSchema = z.object({
  id: z.string().uuid(),
  organisation_id: z.string().uuid(),
  shipment_id: z.string().uuid().nullable().optional(),
  issue_id: z.string().uuid().nullable().optional(),
  title: z.string().min(1),
  status: taskStatusSchema,
  assignee: z.string().uuid().nullable().optional(),
  due_at: z.string().nullable().optional(),
  created_at: z.string(),
  updated_at: z.string(),
});

export const approvalSchema = z.object({
  id: z.string().uuid(),
  organisation_id: z.string().uuid(),
  shipment_id: z.string().uuid(),
  approver: z.string().uuid(),
  decision: approvalDecisionSchema,
  comments: z.string().nullable().optional(),
  created_at: z.string(),
  updated_at: z.string(),
});

export const auditEventSchema = z.object({
  id: z.string().uuid(),
  organisation_id: z.string().uuid(),
  actor: z.string().uuid().nullable().optional(),
  action: z.string().min(1),
  entity: z.string().min(1),
  entity_id: z.string().uuid().nullable().optional(),
  before: z.unknown().nullable().optional(),
  after: z.unknown().nullable().optional(),
  created_at: z.string(),
});

export const aiCacheSchema = z.object({
  id: z.string().uuid(),
  file_sha256: z.string().regex(/^[a-f0-9]{64}$/i),
  kind: z.string().min(1),
  model_id: z.string().min(1),
  response: z.unknown(),
  created_at: z.string(),
});

export type Organisation = z.infer<typeof organisationSchema>;
export type Profile = z.infer<typeof profileSchema>;
export type Shipment = z.infer<typeof shipmentSchema>;
export type ShipmentParty = z.infer<typeof shipmentPartySchema>;
export type Document = z.infer<typeof documentSchema>;
export type Claim = z.infer<typeof claimSchema>;
export type Check = z.infer<typeof checkSchema>;
export type Issue = z.infer<typeof issueSchema>;
export type Task = z.infer<typeof taskSchema>;
export type Approval = z.infer<typeof approvalSchema>;
export type AuditEvent = z.infer<typeof auditEventSchema>;
export type AiCache = z.infer<typeof aiCacheSchema>;

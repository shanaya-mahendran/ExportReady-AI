-- Indexes for the read paths the app uses. Safe to run more than once.

-- Shipment list and dashboard: filter by organisation, newest first.
create index if not exists idx_shipments_org_created
  on public.shipments (organisation_id, created_at desc);

-- Exception queue and dashboard: open issues per organisation.
create index if not exists idx_issues_org_status_created
  on public.issues (organisation_id, status, created_at desc);

create index if not exists idx_issues_org_created
  on public.issues (organisation_id, created_at desc);

-- Workspace tabs read one shipment at a time.
create index if not exists idx_documents_shipment_type
  on public.documents (shipment_id, doc_type);

create index if not exists idx_claims_shipment_fact_page
  on public.claims (shipment_id, fact, page);

create index if not exists idx_checks_shipment_rule
  on public.checks (shipment_id, rule_code);

-- Overview reads whole tables per organisation.
create index if not exists idx_documents_org on public.documents (organisation_id);
create index if not exists idx_claims_org on public.claims (organisation_id);
create index if not exists idx_checklist_org on public.checklist_items (organisation_id);
create index if not exists idx_parties_org on public.shipment_parties (organisation_id);
create index if not exists idx_aliases_org on public.buyer_aliases (organisation_id);
create index if not exists idx_profiles_org on public.profiles (organisation_id);

-- Audit trail: newest first per organisation.
create index if not exists idx_audit_events_org_created_id
  on public.audit_events (organisation_id, created_at desc, id desc);

-- Hand-off lookup by token.
create index if not exists idx_handoff_token_created
  on public.handoff_links (token, created_at desc);

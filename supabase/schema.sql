-- ExportReady AI — database schema
--
-- Safe to run more than once on a development project.
-- Order matters: tables first, then functions that read them, then triggers,
-- then row-level security, then policies, then storage.
--
-- Run only against a non-production Supabase project. See docs/database-setup.md.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------

create table if not exists public.organisations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'documentation', 'viewer', 'researcher')),
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.shipments (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  shipment_reference text,
  status text not null default 'draft' check (status in (
    'draft', 'collecting', 'extracting', 'under_review',
    'issues_open', 'ready_for_approval', 'approved', 'handed_off', 'closed'
  )),
  profile jsonb not null default '{}'::jsonb,
  export_window_start date,
  created_by uuid references auth.users(id),
  approved_at timestamptz,
  handed_off_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.shipment_parties (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  shipment_id uuid not null references public.shipments(id) on delete cascade,
  party_type text not null check (party_type in ('exporter', 'buyer', 'consignee', 'carrier', 'notifier')),
  legal_name text,
  address text,
  country text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  shipment_id uuid not null references public.shipments(id) on delete cascade,
  storage_path text not null,
  doc_type text not null,
  doc_type_suggested text,
  doc_type_confirmed boolean not null default false,
  version integer not null default 1,
  replaces_id uuid references public.documents(id) on delete set null,
  superseded boolean not null default false,
  page_count integer,
  sha256 text,
  processing_status text not null default 'uploaded' check (processing_status in ('uploaded', 'reading', 'ready', 'failed')),
  processing_error text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shipment_id, sha256)
);

create table if not exists public.claims (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  shipment_id uuid not null references public.shipments(id) on delete cascade,
  document_id uuid not null references public.documents(id) on delete cascade,
  fact text not null,
  raw_text text,
  value jsonb,
  unit text,
  page integer,
  snippet text,
  confidence numeric(5,4),
  path text not null check (path in ('A', 'B', 'M')),
  model_id text,
  status text not null default 'proposed' check (status in ('proposed', 'agreed', 'disputed', 'confirmed', 'corrected')),
  confirmed_by uuid references auth.users(id),
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (document_id, fact, path)
);

create table if not exists public.check_runs (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  shipment_id uuid not null references public.shipments(id) on delete cascade,
  run_number integer not null,
  triggered_by uuid references auth.users(id),
  summary jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (shipment_id, run_number)
);

create table if not exists public.checks (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  shipment_id uuid not null references public.shipments(id) on delete cascade,
  check_run_id uuid references public.check_runs(id) on delete cascade,
  claim_id uuid references public.claims(id) on delete set null,
  fact text not null,
  result text not null check (result in ('pass', 'fail', 'na', 'waived')),
  severity text not null check (severity in ('critical', 'warning', 'info')),
  rule_code text not null,
  values_compared jsonb,
  explanation text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.issues (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  shipment_id uuid not null references public.shipments(id) on delete cascade,
  check_run_id uuid references public.check_runs(id) on delete set null,
  rule_code text,
  facts text[] not null default '{}',
  severity text not null check (severity in ('critical', 'warning', 'info')),
  status text not null default 'open' check (status in (
    'open', 'assigned', 'in_progress', 'rechecked', 'resolved', 'overridden'
  )),
  values_compared jsonb,
  explanation text,
  explanation_source text check (explanation_source in ('ai', 'rule')),
  suggested_fix_document text,
  owner uuid references auth.users(id),
  due_at timestamptz,
  waiver_reason text,
  waived_by uuid references auth.users(id),
  waived_at timestamptz,
  resolved_at timestamptz,
  resolved_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Columns added after the first draft of this schema. Safe on a fresh database.
alter table public.issues add column if not exists check_run_id uuid references public.check_runs(id) on delete set null;
alter table public.issues add column if not exists rule_code text;
alter table public.issues add column if not exists facts text[] not null default '{}';
alter table public.issues add column if not exists values_compared jsonb;
alter table public.issues add column if not exists explanation_source text;
alter table public.issues add column if not exists waiver_reason text;
alter table public.issues add column if not exists waived_by uuid references auth.users(id);
alter table public.issues add column if not exists waived_at timestamptz;
alter table public.issues add column if not exists resolved_at timestamptz;
alter table public.issues add column if not exists resolved_by uuid references auth.users(id);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  shipment_id uuid references public.shipments(id) on delete cascade,
  issue_id uuid references public.issues(id) on delete cascade,
  title text not null,
  status text not null default 'open' check (status in ('open', 'in_progress', 'done', 'cancelled')),
  assignee uuid references auth.users(id),
  due_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.approvals (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  shipment_id uuid not null references public.shipments(id) on delete cascade,
  approver uuid not null references auth.users(id),
  kind text not null default 'shipment' check (kind in ('shipment', 'email', 'override')),
  decision text not null check (decision in ('approved', 'rejected', 'pending')),
  comments text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.email_drafts (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  shipment_id uuid not null references public.shipments(id) on delete cascade,
  issue_id uuid references public.issues(id) on delete cascade,
  subject text not null,
  body text not null,
  status text not null default 'draft' check (status in ('draft', 'pending_approval', 'approved', 'rejected')),
  ai_assisted boolean not null default false,
  created_by uuid references auth.users(id),
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.checklist_items (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  shipment_id uuid not null references public.shipments(id) on delete cascade,
  doc_type text not null,
  required boolean not null default true,
  present boolean not null default false,
  source_document_id uuid references public.documents(id) on delete set null,
  last_reviewed_at timestamptz,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shipment_id, doc_type)
);

create table if not exists public.buyer_aliases (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  canonical_name text not null,
  alias text not null,
  approved_by uuid references auth.users(id),
  approved_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (organisation_id, canonical_name, alias)
);

create table if not exists public.handoff_links (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  shipment_id uuid not null references public.shipments(id) on delete cascade,
  token text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.deletion_requests (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  shipment_id uuid not null,
  requested_by uuid references auth.users(id),
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.security_events (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  document_id uuid references public.documents(id) on delete cascade,
  kind text not null,
  detail text,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_events (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  actor uuid references auth.users(id),
  action text not null,
  entity text not null,
  entity_id uuid,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.ai_cache (
  id uuid primary key default gen_random_uuid(),
  file_sha256 text not null,
  kind text not null,
  model_id text not null,
  response jsonb not null,
  created_at timestamptz not null default now(),
  unique (file_sha256, kind, model_id)
);

-- ---------------------------------------------------------------------------
-- 2. Indexes
-- ---------------------------------------------------------------------------

create index if not exists idx_profiles_user_org on public.profiles(user_id, organisation_id);
create index if not exists idx_shipments_org on public.shipments(organisation_id);
create index if not exists idx_documents_shipment on public.documents(shipment_id);
create index if not exists idx_documents_sha256 on public.documents(sha256);
create index if not exists idx_claims_shipment_fact on public.claims(shipment_id, fact);
create index if not exists idx_check_runs_shipment on public.check_runs(shipment_id, run_number desc);
create index if not exists idx_checks_shipment on public.checks(shipment_id);
create index if not exists idx_checks_run on public.checks(check_run_id);
create index if not exists idx_issues_shipment_status on public.issues(shipment_id, status);
create index if not exists idx_issues_owner on public.issues(owner);
create index if not exists idx_tasks_issue on public.tasks(issue_id);
create index if not exists idx_email_drafts_shipment on public.email_drafts(shipment_id);
create index if not exists idx_checklist_shipment on public.checklist_items(shipment_id);
create index if not exists idx_handoff_token on public.handoff_links(token);
create index if not exists idx_audit_events_org_created on public.audit_events(organisation_id, created_at desc);
create index if not exists idx_ai_cache_lookup on public.ai_cache(file_sha256, kind, model_id);

-- ---------------------------------------------------------------------------
-- 3. Functions (after the tables they read)
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- The caller's organisation ids. Security definer so that a policy on
-- public.profiles can call it without recursing into its own policy.
-- The column is named so that `select organisation_id from ...()` works in
-- every policy. The drop is needed because the return type changed.
drop function if exists public.current_organisation_ids();

create or replace function public.current_organisation_ids()
returns table (organisation_id uuid)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p.organisation_id
  from public.profiles p
  where p.user_id = auth.uid();
$$;

create or replace function public.current_role()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p.role
  from public.profiles p
  where p.user_id = auth.uid()
  limit 1;
$$;

create or replace function public.is_organisation_owner(target_organisation uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.profiles p
    where p.user_id = auth.uid()
      and p.organisation_id = target_organisation
      and p.role = 'owner'
  );
$$;

revoke execute on function public.current_organisation_ids() from public;
revoke execute on function public.current_role() from public;
revoke execute on function public.is_organisation_owner(uuid) from public;
grant execute on function public.current_organisation_ids() to authenticated;
grant execute on function public.current_role() to authenticated;
grant execute on function public.is_organisation_owner(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Triggers
-- ---------------------------------------------------------------------------

drop trigger if exists organisations_updated_at on public.organisations;
drop trigger if exists profiles_updated_at on public.profiles;
drop trigger if exists shipments_updated_at on public.shipments;
drop trigger if exists shipment_parties_updated_at on public.shipment_parties;
drop trigger if exists documents_updated_at on public.documents;
drop trigger if exists claims_updated_at on public.claims;
drop trigger if exists check_runs_updated_at on public.check_runs;
drop trigger if exists checks_updated_at on public.checks;
drop trigger if exists issues_updated_at on public.issues;
drop trigger if exists tasks_updated_at on public.tasks;
drop trigger if exists approvals_updated_at on public.approvals;
drop trigger if exists email_drafts_updated_at on public.email_drafts;
drop trigger if exists checklist_items_updated_at on public.checklist_items;

create trigger organisations_updated_at before update on public.organisations for each row execute function public.set_updated_at();
create trigger profiles_updated_at before update on public.profiles for each row execute function public.set_updated_at();
create trigger shipments_updated_at before update on public.shipments for each row execute function public.set_updated_at();
create trigger shipment_parties_updated_at before update on public.shipment_parties for each row execute function public.set_updated_at();
create trigger documents_updated_at before update on public.documents for each row execute function public.set_updated_at();
create trigger claims_updated_at before update on public.claims for each row execute function public.set_updated_at();
create trigger checks_updated_at before update on public.checks for each row execute function public.set_updated_at();
create trigger issues_updated_at before update on public.issues for each row execute function public.set_updated_at();
create trigger tasks_updated_at before update on public.tasks for each row execute function public.set_updated_at();
create trigger approvals_updated_at before update on public.approvals for each row execute function public.set_updated_at();
create trigger email_drafts_updated_at before update on public.email_drafts for each row execute function public.set_updated_at();
create trigger checklist_items_updated_at before update on public.checklist_items for each row execute function public.set_updated_at();

-- Audit events are append-only. A deletion audit event must survive the
-- deletion of the data it describes, so this table has no delete path.
create or replace function public.prevent_audit_mutation()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  raise exception 'audit_events is append-only';
end;
$$;

drop trigger if exists audit_events_append_only_update on public.audit_events;
drop trigger if exists audit_events_append_only_delete on public.audit_events;
create trigger audit_events_append_only_update before update on public.audit_events for each row execute function public.prevent_audit_mutation();
create trigger audit_events_append_only_delete before delete on public.audit_events for each row execute function public.prevent_audit_mutation();

-- ---------------------------------------------------------------------------
-- 5. Row-level security
-- ---------------------------------------------------------------------------

alter table public.organisations enable row level security;
alter table public.profiles enable row level security;
alter table public.shipments enable row level security;
alter table public.shipment_parties enable row level security;
alter table public.documents enable row level security;
alter table public.claims enable row level security;
alter table public.check_runs enable row level security;
alter table public.checks enable row level security;
alter table public.issues enable row level security;
alter table public.tasks enable row level security;
alter table public.approvals enable row level security;
alter table public.email_drafts enable row level security;
alter table public.checklist_items enable row level security;
alter table public.buyer_aliases enable row level security;
alter table public.handoff_links enable row level security;
alter table public.deletion_requests enable row level security;
alter table public.security_events enable row level security;
alter table public.audit_events enable row level security;
alter table public.ai_cache enable row level security;

-- ---------------------------------------------------------------------------
-- 6. Policies
-- ---------------------------------------------------------------------------

drop policy if exists organisations_select on public.organisations;
drop policy if exists organisations_update on public.organisations;
create policy organisations_select on public.organisations for select to authenticated
  using (id in (select public.current_organisation_ids()));
create policy organisations_update on public.organisations for update to authenticated
  using (public.is_organisation_owner(id))
  with check (public.is_organisation_owner(id));

drop policy if exists profiles_select on public.profiles;
drop policy if exists profiles_insert on public.profiles;
drop policy if exists profiles_update on public.profiles;
drop policy if exists profiles_delete on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (organisation_id in (select public.current_organisation_ids()));
-- Only an owner may add, change or remove a profile. This stops a
-- documentation user from promoting themselves to owner.
create policy profiles_insert on public.profiles for insert to authenticated
  with check (public.is_organisation_owner(organisation_id));
create policy profiles_update on public.profiles for update to authenticated
  using (public.is_organisation_owner(organisation_id))
  with check (public.is_organisation_owner(organisation_id));
create policy profiles_delete on public.profiles for delete to authenticated
  using (public.is_organisation_owner(organisation_id));

drop policy if exists shipments_all on public.shipments;
create policy shipments_all on public.shipments for all to authenticated
  using (organisation_id in (select public.current_organisation_ids()))
  with check (organisation_id in (select public.current_organisation_ids()));

drop policy if exists shipment_parties_all on public.shipment_parties;
create policy shipment_parties_all on public.shipment_parties for all to authenticated
  using (organisation_id in (select public.current_organisation_ids()))
  with check (organisation_id in (select public.current_organisation_ids()));

drop policy if exists documents_all on public.documents;
create policy documents_all on public.documents for all to authenticated
  using (organisation_id in (select public.current_organisation_ids()))
  with check (organisation_id in (select public.current_organisation_ids()));

drop policy if exists claims_all on public.claims;
create policy claims_all on public.claims for all to authenticated
  using (organisation_id in (select public.current_organisation_ids()))
  with check (organisation_id in (select public.current_organisation_ids()));

drop policy if exists check_runs_all on public.check_runs;
create policy check_runs_all on public.check_runs for all to authenticated
  using (organisation_id in (select public.current_organisation_ids()))
  with check (organisation_id in (select public.current_organisation_ids()));

drop policy if exists checks_all on public.checks;
create policy checks_all on public.checks for all to authenticated
  using (organisation_id in (select public.current_organisation_ids()))
  with check (organisation_id in (select public.current_organisation_ids()));

drop policy if exists issues_all on public.issues;
create policy issues_all on public.issues for all to authenticated
  using (organisation_id in (select public.current_organisation_ids()))
  with check (organisation_id in (select public.current_organisation_ids()));

drop policy if exists tasks_all on public.tasks;
create policy tasks_all on public.tasks for all to authenticated
  using (organisation_id in (select public.current_organisation_ids()))
  with check (organisation_id in (select public.current_organisation_ids()));

drop policy if exists approvals_all on public.approvals;
create policy approvals_all on public.approvals for all to authenticated
  using (organisation_id in (select public.current_organisation_ids()))
  with check (organisation_id in (select public.current_organisation_ids()));

drop policy if exists email_drafts_all on public.email_drafts;
create policy email_drafts_all on public.email_drafts for all to authenticated
  using (organisation_id in (select public.current_organisation_ids()))
  with check (organisation_id in (select public.current_organisation_ids()));

drop policy if exists checklist_items_all on public.checklist_items;
create policy checklist_items_all on public.checklist_items for all to authenticated
  using (organisation_id in (select public.current_organisation_ids()))
  with check (organisation_id in (select public.current_organisation_ids()));

drop policy if exists buyer_aliases_all on public.buyer_aliases;
create policy buyer_aliases_all on public.buyer_aliases for all to authenticated
  using (organisation_id in (select public.current_organisation_ids()))
  with check (organisation_id in (select public.current_organisation_ids()));

drop policy if exists handoff_links_all on public.handoff_links;
create policy handoff_links_all on public.handoff_links for all to authenticated
  using (organisation_id in (select public.current_organisation_ids()))
  with check (organisation_id in (select public.current_organisation_ids()));

drop policy if exists deletion_requests_all on public.deletion_requests;
create policy deletion_requests_all on public.deletion_requests for all to authenticated
  using (organisation_id in (select public.current_organisation_ids()))
  with check (organisation_id in (select public.current_organisation_ids()));

drop policy if exists security_events_all on public.security_events;
create policy security_events_all on public.security_events for all to authenticated
  using (organisation_id in (select public.current_organisation_ids()))
  with check (organisation_id in (select public.current_organisation_ids()));

drop policy if exists audit_select on public.audit_events;
drop policy if exists audit_insert on public.audit_events;
create policy audit_select on public.audit_events for select to authenticated
  using (organisation_id in (select public.current_organisation_ids()));
create policy audit_insert on public.audit_events for insert to authenticated
  with check (organisation_id in (select public.current_organisation_ids()));

drop policy if exists ai_cache_service_only on public.ai_cache;
create policy ai_cache_service_only on public.ai_cache for all to service_role
  using (true)
  with check (true);

-- ---------------------------------------------------------------------------
-- 7. Storage
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('documents', 'documents', false)
on conflict (id) do update set public = excluded.public;

drop policy if exists documents_storage_select on storage.objects;
drop policy if exists documents_storage_insert on storage.objects;
drop policy if exists documents_storage_update on storage.objects;
drop policy if exists documents_storage_delete on storage.objects;

create policy documents_storage_select on storage.objects for select to authenticated
using (
  bucket_id = 'documents'
  and split_part(name, '/', 1) in (select organisation_id::text from public.current_organisation_ids())
);

create policy documents_storage_insert on storage.objects for insert to authenticated
with check (
  bucket_id = 'documents'
  and split_part(name, '/', 1) in (select organisation_id::text from public.current_organisation_ids())
);

create policy documents_storage_update on storage.objects for update to authenticated
using (
  bucket_id = 'documents'
  and split_part(name, '/', 1) in (select organisation_id::text from public.current_organisation_ids())
)
with check (
  bucket_id = 'documents'
  and split_part(name, '/', 1) in (select organisation_id::text from public.current_organisation_ids())
);

create policy documents_storage_delete on storage.objects for delete to authenticated
using (
  bucket_id = 'documents'
  and split_part(name, '/', 1) in (select organisation_id::text from public.current_organisation_ids())
);

-- ---------------------------------------------------------------------------
-- 8. Grants
-- ---------------------------------------------------------------------------

grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;

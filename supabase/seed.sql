-- Development seed. Synthetic data only.
-- Run only on a non-production Supabase project, after supabase/schema.sql.
--
-- Order:
--   1. npx tsx scripts/seed-auth.ts      (creates the two test users through GoTrue)
--   2. run this file                     (creates the organisations, profiles and shipments)
--
-- It creates one test owner and three empty shipments. The second
-- organisation is added by supabase/seed-rls.sql, for the isolation tests.

do $$
declare
  owner_id uuid;
  owner_org_id uuid := '20000000-0000-4000-8000-000000000001';
begin
  if to_regclass('auth.users') is null then
    raise exception 'auth.users is missing: run this in a Supabase project, not a plain Postgres database';
  end if;

  select id into owner_id
  from auth.users
  where email = 'demo-owner@exportready.local';

  if owner_id is null then
    raise exception 'No auth user demo-owner@exportready.local. Run scripts/seed-auth.ts first.';
  end if;

  insert into public.organisations (id, name)
  values (owner_org_id, 'ExportReady Demo Organisation')
  on conflict (id) do update set name = excluded.name, updated_at = now();

  insert into public.profiles (organisation_id, user_id, role, display_name)
  values (owner_org_id, owner_id, 'owner', 'Demo Owner')
  on conflict (user_id) do update set
    organisation_id = excluded.organisation_id,
    role = excluded.role,
    display_name = excluded.display_name,
    updated_at = now();

  insert into public.shipments (id, organisation_id, shipment_reference, status, created_by)
  values
    ('30000000-0000-4000-8000-000000000001', owner_org_id, 'SYN-001', 'draft', owner_id),
    ('30000000-0000-4000-8000-000000000002', owner_org_id, 'SYN-002', 'draft', owner_id),
    ('30000000-0000-4000-8000-000000000003', owner_org_id, 'SYN-003', 'draft', owner_id)
  on conflict (id) do update set
    shipment_reference = excluded.shipment_reference,
    status = excluded.status,
    updated_at = now();
end;
$$;

-- Second organisation and user, for the isolation tests only.
-- Synthetic data. Run only on the development project, after:
--   npx tsx scripts/seed-auth.ts
--   supabase/seed.sql
--
-- Never run this against production.

do $$
declare
  other_id uuid;
  other_org_id uuid := '20000000-0000-4000-8000-000000000002';
begin
  if to_regclass('auth.users') is null then
    raise exception 'auth.users is missing: run this in a Supabase project';
  end if;

  select id into other_id
  from auth.users
  where email = 'other-org-viewer@exportready.local';

  if other_id is null then
    raise exception 'No auth user other-org-viewer@exportready.local. Run scripts/seed-auth.ts first.';
  end if;

  insert into public.organisations (id, name)
  values (other_org_id, 'Other Organisation (test)')
  on conflict (id) do update set name = excluded.name, updated_at = now();

  insert into public.profiles (organisation_id, user_id, role, display_name)
  values (other_org_id, other_id, 'viewer', 'Other Org Viewer')
  on conflict (user_id) do update set
    organisation_id = excluded.organisation_id,
    role = excluded.role,
    updated_at = now();

  insert into public.shipments (id, organisation_id, shipment_reference, status, created_by)
  values ('30000000-0000-4000-8000-000000000099', other_org_id, 'OTHER-001', 'draft', other_id)
  on conflict (id) do update set
    shipment_reference = excluded.shipment_reference,
    updated_at = now();
end;
$$;

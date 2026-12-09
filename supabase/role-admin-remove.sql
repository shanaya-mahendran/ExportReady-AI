-- Removes the organisation admin role. The exporter manager (owner) covers it.
-- Run only after no profile holds the role.

alter table public.profiles drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('owner', 'documentation', 'viewer', 'researcher'));

-- Adds the organisation admin role. Safe to run more than once.
-- Organisation admin holds the same rights as the exporter manager.

alter table public.profiles drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('owner', 'admin', 'documentation', 'viewer', 'researcher'));

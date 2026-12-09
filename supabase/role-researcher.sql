-- Adds the researcher role. Safe to run more than once.
-- Researcher is read-only and sees the evaluation dashboard.

alter table public.profiles drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('owner', 'documentation', 'viewer', 'researcher'));

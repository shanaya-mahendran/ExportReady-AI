-- The CusDec registration date starts the 30-day export window.
alter table public.shipments
  add column if not exists cusdec_registered_at date;

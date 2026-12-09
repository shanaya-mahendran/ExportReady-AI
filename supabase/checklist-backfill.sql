-- Gives every shipment the three required checklist items when it has none.
-- Safe to run more than once.

insert into public.checklist_items (organisation_id, shipment_id, doc_type, required, present)
select s.organisation_id, s.id, d.doc_type, true, false
from public.shipments s
cross join (values ('invoice'), ('packing_list'), ('bill_of_lading')) as d(doc_type)
where not exists (
  select 1
  from public.checklist_items c
  where c.shipment_id = s.id and c.doc_type = d.doc_type
);

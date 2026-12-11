-- Adds "Event sign" to the kinds of file kept on a catering customer
-- (the table signs Cravin prints for an event). Safe to run more than once.

alter table public.catering_documents drop constraint if exists catering_documents_kind_check;
alter table public.catering_documents add constraint catering_documents_kind_check
  check (kind in ('invoice', 'order_form', 'receipt', 'event_sign', 'other'));

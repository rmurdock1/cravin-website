-- Catering Phase 3B: invoices and other files on a catering customer.
--
-- Golda keeps invoices (formal invoices and printed web forms marked paid) in a
-- Google Drive folder. Staff need them on the customer profile and the order
-- page, without each person needing access to that Drive folder, so the files
-- are copied into a PRIVATE storage bucket. They can only be opened through a
-- short-lived signed URL made on the server, and every view is logged.
--
-- A document always belongs to a customer. It can also point at one order
-- (lead); if that order is deleted the document stays with the customer.
--
-- Safe to run more than once.

create table if not exists public.catering_documents (
  id             uuid primary key default gen_random_uuid(),
  customer_id    uuid not null references public.catering_customers(id) on delete cascade,
  lead_id        uuid references public.catering_leads(id) on delete set null,
  kind           text not null default 'invoice'
                   check (kind in ('invoice', 'order_form', 'receipt', 'other')),
  title          text not null check (length(title) between 1 and 200),
  invoice_number text check (invoice_number is null or length(invoice_number) <= 40),
  amount_cents   int check (amount_cents is null or amount_cents >= 0),
  paid_on        date,
  payment_method text check (payment_method is null or length(payment_method) <= 80),
  note           text check (note is null or length(note) <= 2000),
  storage_path   text not null unique,      -- object path in the catering-documents bucket
  file_name      text not null,
  mime_type      text,
  size_bytes     bigint,
  source_url     text,                       -- where it came from, e.g. the Drive file
  uploaded_by    uuid references public.profiles(id) on delete set null,
  created_at     timestamptz not null default now()
);

create index if not exists catering_documents_customer_idx on public.catering_documents(customer_id);
create index if not exists catering_documents_lead_idx on public.catering_documents(lead_id) where lead_id is not null;

alter table public.catering_documents enable row level security;

drop policy if exists "catering_documents_read" on public.catering_documents;
drop policy if exists "catering_documents_insert" on public.catering_documents;
drop policy if exists "catering_documents_update" on public.catering_documents;
drop policy if exists "catering_documents_delete" on public.catering_documents;

create policy "catering_documents_read" on public.catering_documents for select
  using (private.is_catering_staff());
create policy "catering_documents_insert" on public.catering_documents for insert
  with check (private.is_catering_staff() and uploaded_by = auth.uid());
create policy "catering_documents_update" on public.catering_documents for update
  using (private.is_catering_staff()) with check (private.is_catering_staff());
create policy "catering_documents_delete" on public.catering_documents for delete
  using (private.is_catering_staff());

revoke all on public.catering_documents from anon;
revoke all on public.catering_documents from authenticated;
grant select, insert, update, delete on public.catering_documents to authenticated;

-- ---------- Private bucket ----------
-- 10 MB, PDFs and photos. Storage enforces this as a backstop to the browser's checks.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'catering-documents', 'catering-documents', false, 10485760,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic']
)
on conflict (id) do nothing;

drop policy if exists "catering_docs_read" on storage.objects;
drop policy if exists "catering_docs_insert" on storage.objects;
drop policy if exists "catering_docs_delete" on storage.objects;

create policy "catering_docs_read" on storage.objects for select
  using (bucket_id = 'catering-documents' and private.is_catering_staff());
create policy "catering_docs_insert" on storage.objects for insert
  with check (bucket_id = 'catering-documents' and private.is_catering_staff());
create policy "catering_docs_delete" on storage.objects for delete
  using (bucket_id = 'catering-documents' and private.is_catering_staff());

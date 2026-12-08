-- Phase 3: a one-off sweep of older catering@ mail (the last 6 months).
--
-- Swept emails go through the same Claude reading as new mail. Where the result
-- only fills gaps (a missing phone or company, an order detail that is still
-- blank, a past order that is not on file yet), it is applied automatically and
-- recorded in auto_applied. Anything that would change data already on file
-- goes to Catering > Inbox for review, like new mail.

alter table public.catering_emails
  add column if not exists from_sweep boolean not null default false,
  -- What was filled in automatically: { customer: [fields], order: [fields], new_order: bool, lead_id }
  add column if not exists auto_applied jsonb;

-- New mail is always read before swept mail.
create index if not exists catering_emails_queue_idx
  on public.catering_emails (from_sweep, received_at)
  where status in ('pending', 'error');

alter table public.google_connections
  add column if not exists gmail_sweep_status text
    check (gmail_sweep_status in ('listing', 'reading', 'done', 'stopped')),
  add column if not exists gmail_sweep_query text,
  add column if not exists gmail_sweep_page_token text,
  add column if not exists gmail_sweep_listed integer not null default 0,
  add column if not exists gmail_sweep_started_at timestamptz;

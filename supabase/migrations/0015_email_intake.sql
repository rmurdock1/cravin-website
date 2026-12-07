-- Catering Phase 3B: email intake.
--
-- New mail in the catering@cravinjc.com inbox (including emails staff forward
-- to it) is read by the server through the Gmail API. Claude decides whether
-- each email is about catering and, if it is, suggests which customer and order
-- it belongs to and what should change. Nothing changes until a staff member
-- clicks Apply in Catering > Inbox.
--
-- Safe to run more than once.

-- ---------- Gmail state on the connected Google account ----------
alter table public.google_connections
  add column if not exists gmail_history_id       text,         -- where the next inbox read starts
  add column if not exists gmail_watch_expires_at timestamptz,  -- Gmail push stops after 7 days unless renewed
  add column if not exists gmail_enabled          boolean not null default false,
  add column if not exists gmail_checked_at       timestamptz;

-- ---------- One row per email read from the inbox ----------
create table if not exists public.catering_emails (
  id                  uuid primary key default gen_random_uuid(),
  gmail_message_id    text not null unique,
  gmail_thread_id     text,
  received_at         timestamptz not null,
  from_email          text,
  from_name           text,
  to_emails           text,
  subject             text,
  snippet             text,
  body_text           text,           -- plain text, trimmed; staff read it on the Inbox page
  forwarded_by        text,           -- a cravinjc.com address when staff forwarded it
  -- pending: waiting for Claude. ignored: not about catering (or skipped by a rule).
  -- proposed: waiting for staff. applied / dismissed: done. error: Claude failed; retried.
  status              text not null default 'pending'
                      check (status in ('pending', 'ignored', 'proposed', 'applied', 'dismissed', 'error')),
  skip_reason         text,
  proposal            jsonb,          -- what Claude suggests; see lib/catering-email-intake.ts
  matched_customer_id uuid references public.catering_customers(id) on delete set null,
  matched_lead_id     uuid references public.catering_leads(id) on delete set null,
  match_method        text,           -- email | phone | claude | none
  attempts            int not null default 0,
  claimed_at          timestamptz,    -- a worker is reading it; stale after a few minutes
  error               text,
  processed_at        timestamptz,
  reviewed_by         uuid references public.profiles(id) on delete set null,
  reviewed_at         timestamptz,
  applied_lead_id     uuid references public.catering_leads(id) on delete set null,
  created_at          timestamptz not null default now()
);
create index if not exists catering_emails_status_idx on public.catering_emails(status, received_at desc);
create index if not exists catering_emails_lead_idx on public.catering_emails(applied_lead_id);
create index if not exists catering_emails_customer_idx on public.catering_emails(matched_customer_id);

-- Catering staff read emails and mark them reviewed through the app's server
-- actions; inserts and Claude's results come only from the service role.
alter table public.catering_emails enable row level security;
drop policy if exists "catering_emails_read" on public.catering_emails;
create policy "catering_emails_read" on public.catering_emails for select
  using (private.is_catering_staff());
revoke all on public.catering_emails from anon;
revoke all on public.catering_emails from authenticated;
grant select on public.catering_emails to authenticated;

-- ---------- Every Claude call, for the future spend dashboard ----------
create table if not exists public.ai_usage (
  id                 uuid primary key default gen_random_uuid(),
  feature            text not null,   -- e.g. catering_email_intake
  model              text not null,
  input_tokens       int not null default 0,
  output_tokens      int not null default 0,
  cache_read_tokens  int not null default 0,
  cost_usd           numeric(10, 5),
  ref                text,            -- what the call was about (an email id)
  created_at         timestamptz not null default now()
);
create index if not exists ai_usage_created_idx on public.ai_usage(created_at desc);
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon;
revoke all on public.ai_usage from authenticated;

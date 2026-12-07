-- Catering Phase 3B: confirmed orders on the catering@ Google Calendar.
--
-- An Admin connects the catering@cravinjc.com Google account once, from
-- Catering > Settings. The site keeps that account's refresh token (encrypted
-- on the server before it is stored) and uses it to add, change and remove
-- calendar events as orders move. Later the same connection will read the
-- catering@ inbox for email intake.
--
-- Safe to run more than once.

-- ---------- The connected Google account ----------
-- Only the server (service role) reads or writes this table: there are no RLS
-- policies, and signed-in users have no grants on it.
create table if not exists public.google_connections (
  id                text primary key,             -- 'catering'
  account_email     text not null,
  refresh_token_enc text not null,                -- AES-256-GCM, see lib/google.ts
  scopes            text[] not null default '{}',
  calendar_id       text not null default 'primary',
  connected_by      uuid references public.profiles(id) on delete set null,
  connected_at      timestamptz not null default now(),
  last_error        text,
  last_error_at     timestamptz
);

alter table public.google_connections enable row level security;
revoke all on public.google_connections from anon;
revoke all on public.google_connections from authenticated;

-- ---------- Calendar state on each order ----------
-- The event id is derived from the order id, so these columns only record
-- whether the order is on the calendar and whether the last attempt worked.
alter table public.catering_leads
  add column if not exists calendar_event_id  text,
  add column if not exists calendar_event_url text,
  add column if not exists calendar_synced_at timestamptz,
  add column if not exists calendar_error     text;

-- The cron sweep looks for confirmed or completed orders that changed after
-- their last sync.
create index if not exists catering_leads_calendar_idx
  on public.catering_leads(stage, event_date)
  where stage in ('confirmed', 'completed') or calendar_event_id is not null;

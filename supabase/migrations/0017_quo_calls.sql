-- Phone calls on the catering line (Quo) go through the same review as email.
--
-- When Quo finishes a call's transcript it notifies /api/quo/webhook. The call
-- is saved as a row in catering_emails with channel = 'call' (the transcript is
-- the body), so Claude reads it, it shows up in Catering > Inbox, and a clear
-- stage change moves the order on its own, exactly like an email.
--
-- Safe to run more than once.

alter table public.catering_emails
  add column if not exists channel        text not null default 'email' check (channel in ('email', 'call')),
  add column if not exists call_direction text check (call_direction in ('incoming', 'outgoing')),
  add column if not exists call_phone     text,      -- the customer's number, E.164
  add column if not exists call_duration  integer,   -- seconds
  add column if not exists call_summary   text;      -- Quo's own summary and next steps

-- One row: the Quo webhook that sends calls here. The signing secret is
-- encrypted with a key derived from the service-role key (lib/google.ts).
create table if not exists public.quo_connection (
  id              integer primary key default 1 check (id = 1),
  webhook_id      text not null,
  webhook_secret  text not null,
  connected_by    uuid references public.profiles(id) on delete set null,
  connected_at    timestamptz not null default now(),
  last_event_at   timestamptz,
  last_error      text,
  last_error_at   timestamptz
);
alter table public.quo_connection enable row level security;
revoke all on public.quo_connection from anon;
revoke all on public.quo_connection from authenticated;

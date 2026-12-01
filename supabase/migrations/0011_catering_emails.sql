-- Catering funnel, Phase 2: automatic emails and reminders.
--
-- Adds two settings. Everything else Phase 2 needs (auto_reply_variant,
-- auto_reply_sent_at, email_sent / alert_sent events, business_closures) is
-- already in 0010.
--
--   emails_enabled       Master switch for every catering email (customer
--                        auto-replies, staff alerts, reminders). Starts OFF so
--                        merging the code sends nothing until an owner turns it
--                        on in Catering > Settings.
--   reminder_recipients  Extra people (on top of the alert recipients) who get
--                        the "still needs a reply" reminders, e.g. the owner.
--
-- Safe to run more than once.

insert into public.catering_settings (key, value) values
  ('emails_enabled',      'false'),
  ('reminder_recipients', '[]')
on conflict (key) do nothing;

-- Reminders and alerts are recorded as alert_sent events with metadata.kind
-- ('new_lead', 'reminder_1', 'reminder_2'). This index makes the "already
-- reminded?" check fast and guarantees one successful record per kind.
create unique index if not exists catering_lead_events_alert_once
  on public.catering_lead_events (lead_id, (metadata->>'kind'))
  where type = 'alert_sent' and metadata->>'status' = 'sent';

-- Separate on/off switch for the "still needs a reply" reminders.
--
--   reminders_enabled  When false, the half-hourly catering cron sends no
--                      reminder emails. Customer auto-replies, new lead alerts,
--                      email retries and the catering@ inbox check carry on.
--                      Starts OFF (Dec 2026: the catering manager is not yet
--                      using the platform, so leads stay New and reminders were
--                      piling up). Turn back on in Catering > Settings.
--
-- The code treats a missing row as off, so the pause works before this runs.
-- This row is only needed to turn reminders back on. Safe to run more than once.

insert into public.catering_settings (key, value) values
  ('reminders_enabled', 'false')
on conflict (key) do nothing;

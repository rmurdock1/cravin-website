-- Catering Phase 3A: a "not verified" flag for old catering orders.
--
-- The 39 requests imported from Netlify Forms on 2026-12-01 are real history,
-- but nobody has checked their amounts against invoices yet, and moving them out
-- of New now would record today as their "first reply". The flag keeps them out
-- of the numbers until staff check them:
--   * Booked and pipeline totals, and a customer's lifetime booked amount
--   * "Needs reply" (badge, count and reminders)
--   * Response time: first_response_at is not stamped while a lead is not
--     verified, so clearing the backlog does not look like slow replies.
-- Staff clear the flag on the lead page ("Mark as verified").
--
-- Safe to run more than once.

alter table public.catering_leads
  add column if not exists not_verified boolean not null default false;

-- Flag every lead the Netlify import created. (Live website leads that the
-- import only linked to a Netlify submission keep their own "Submitted ..."
-- created event, so they are not matched.)
update public.catering_leads l
set not_verified = true
where not l.not_verified
  and exists (
    select 1 from public.catering_lead_events e
    where e.lead_id = l.id and e.type = 'created' and e.body = 'Imported from Netlify Forms'
  );

-- Same stage stamps as 0010, except first_response_at waits until the lead is verified.
create or replace function private.catering_lead_stage_stamps()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.stage is distinct from old.stage then
    if new.stage <> 'new' and new.first_response_at is null and not new.not_verified then
      new.first_response_at := now();
    end if;
    if new.stage = 'quoted'    and new.quoted_at    is null then new.quoted_at    := now(); end if;
    if new.stage = 'confirmed' and new.confirmed_at is null then new.confirmed_at := now(); end if;
    if new.stage = 'completed' and new.completed_at is null then new.completed_at := now(); end if;
    if new.stage = 'lost'      and new.lost_at      is null then new.lost_at      := now(); end if;
  end if;
  return new;
end;
$$;

-- Customer roll-up: unverified amounts don't count toward lifetime booked.
create or replace view public.catering_customer_stats with (security_invoker = true) as
select
  c.id as customer_id,
  count(l.id) filter (where l.stage <> 'spam')                          as lead_count,
  count(l.id) filter (where l.stage in ('confirmed', 'completed'))      as won_count,
  coalesce(sum(coalesce(l.final_cents, l.quoted_cents))
    filter (where l.stage in ('confirmed', 'completed') and not l.not_verified), 0) as lifetime_booked_cents,
  min(l.created_at) filter (where l.stage <> 'spam')                    as first_lead_at,
  max(l.created_at) filter (where l.stage <> 'spam')                    as last_lead_at
from public.catering_customers c
left join public.catering_leads l on l.customer_id = c.id
group by c.id;

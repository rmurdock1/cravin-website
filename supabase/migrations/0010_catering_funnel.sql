-- Catering funnel, Phase 1: capture every catering request in Supabase and track
-- it through stages on the admin board.
--
-- WRITE PATH: website leads are inserted ONLY server-side with the service role
-- (the /api/catering/lead route handler and scripts/import-netlify-catering.mjs).
-- `anon` has no grants on any table here. Staff (`authenticated`) reach these
-- tables only through RLS, which allows owners and catering managers.
--
-- ROLE SPLIT: before this migration private.is_active_staff() meant "any active
-- profile", and every HR table (staff, documents, applications, postings) is
-- gated on it. Adding a catering_manager role would have handed those people HR
-- access. So is_active_staff() is narrowed below to owner + hr_manager, and a new
-- private.is_catering_staff() covers owner + catering_manager. Owners and HR
-- managers keep exactly the access they have today.
--
-- ENUM NOTE: a value added with ALTER TYPE ... ADD VALUE cannot be USED in the
-- same transaction (the SQL editor runs this file as one). The helpers therefore
-- compare role::text, never the enum literal, so the file runs in one go.

-- ---------- Role ----------
alter type public.user_role add value if not exists 'catering_manager';

-- Optional per-user location scope for catering managers (slugs). Empty = all.
alter table public.profiles
  add column if not exists catering_locations text[] not null default '{}';

-- HR access: owner or hr_manager (was: any active profile).
create or replace function private.is_active_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and is_active = true and role::text in ('owner', 'hr_manager')
  );
$$;

-- Catering access: owner or catering_manager.
create or replace function private.is_catering_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and is_active = true and role::text in ('owner', 'catering_manager')
  );
$$;
grant execute on function private.is_catering_staff() to anon, authenticated;

-- ---------- Enums ----------
create type public.catering_lead_source as enum (
  'web_build_order', 'web_quick_inquiry', 'phone', 'email', 'walk_in', 'ezcater', 'other'
);
create type public.catering_stage as enum (
  'new', 'contacted', 'quoted', 'confirmed', 'completed', 'lost', 'spam'
);
create type public.catering_payment_status as enum ('none', 'deposit', 'paid', 'refunded');
create type public.catering_lead_event_type as enum (
  'created', 'stage_change', 'note', 'email_sent', 'call_logged', 'field_change', 'alert_sent'
);

-- ---------- Customers ----------
-- One row per person or organization contact. The app matches on lowercased
-- email first, then on E.164 phone (see lib/catering-customers.ts).
create table public.catering_customers (
  id               uuid primary key default gen_random_uuid(),
  full_name        text not null,
  email            text check (email is null or email = lower(email)),
  phone            text,           -- E.164 when it could be normalized
  company          text,
  marketing_opt_in boolean not null default false,
  opt_in_at        timestamptz,
  opt_in_source    text,
  notes            text,           -- staff only
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create unique index catering_customers_email_key on public.catering_customers(email)
  where email is not null;
create index catering_customers_phone_idx on public.catering_customers(phone)
  where phone is not null;

create trigger catering_customers_updated_at before update on public.catering_customers
  for each row execute function private.set_updated_at();

-- ---------- Leads ----------
create table public.catering_leads (
  id                     uuid primary key default gen_random_uuid(),
  customer_id            uuid not null references public.catering_customers(id) on delete restrict,
  location               text,     -- ossining | white-plains | mount-vernon | null (not chosen)
  source                 public.catering_lead_source not null,
  event_date             date,
  event_time             text,
  guest_count            int check (guest_count is null or guest_count between 1 and 100000),
  event_type             text,
  utensils_needed        boolean,
  message                text,
  cart                   jsonb,    -- [{ id, name, size, qty, price_cents }], priced on the server
  cart_total_cents       int check (cart_total_cents is null or cart_total_cents >= 0),
  browser_total_cents    int,      -- what the customer's browser showed, when it differed
  price_mismatch         boolean not null default false,
  quoted_cents           int check (quoted_cents is null or quoted_cents >= 0),
  final_cents            int check (final_cents is null or final_cents >= 0),
  payment_status         public.catering_payment_status not null default 'none',
  stage                  public.catering_stage not null default 'new',
  lost_reason            text,
  assigned_to            uuid references public.profiles(id) on delete set null,
  first_response_at      timestamptz,
  quoted_at              timestamptz,
  confirmed_at           timestamptz,
  completed_at           timestamptz,
  lost_at                timestamptz,
  auto_reply_variant     text,
  auto_reply_sent_at     timestamptz,
  review_request_sent_at timestamptz,
  attribution            jsonb,    -- utm_*, gclid, landing_page
  netlify_submission_id  text unique,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  constraint catering_leads_lost_reason check (stage <> 'lost' or lost_reason is not null),
  constraint catering_leads_quote check (stage <> 'quoted' or quoted_cents is not null)
);
create index catering_leads_stage_idx    on public.catering_leads(stage);
create index catering_leads_created_idx  on public.catering_leads(created_at desc);
create index catering_leads_event_idx    on public.catering_leads(event_date);
create index catering_leads_customer_idx on public.catering_leads(customer_id);
create index catering_leads_location_idx on public.catering_leads(location);

create trigger catering_leads_updated_at before update on public.catering_leads
  for each row execute function private.set_updated_at();

-- Stage timestamps live in the database so every write path (admin, scripts,
-- future automations) records them the same way. first_response_at is set the
-- first time a lead leaves `new`; the other stamps keep their first value.
create or replace function private.catering_lead_stage_stamps()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.stage is distinct from old.stage then
    if new.stage <> 'new' and new.first_response_at is null then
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
create trigger catering_leads_stage_stamps before insert or update on public.catering_leads
  for each row execute function private.catering_lead_stage_stamps();

-- ---------- Timeline (append-only) ----------
create table public.catering_lead_events (
  id         uuid primary key default gen_random_uuid(),
  lead_id    uuid not null references public.catering_leads(id) on delete cascade,
  type       public.catering_lead_event_type not null,
  from_stage public.catering_stage,
  to_stage   public.catering_stage,
  body       text,
  metadata   jsonb,
  actor_id   uuid references public.profiles(id) on delete set null,  -- null = system
  created_at timestamptz not null default now()
);
create index catering_lead_events_lead_idx on public.catering_lead_events(lead_id, created_at);

-- ---------- Closures ----------
-- Days a store is closed beyond its weekly hours (weekly hours stay in
-- lib/site-data.ts). location null = every location.
create table public.business_closures (
  id         uuid primary key default gen_random_uuid(),
  location   text,
  date       date not null,
  reason     text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index business_closures_unique on public.business_closures(coalesce(location, ''), date);

-- ---------- Settings (key/value, owner-editable) ----------
create table public.catering_settings (
  key        text primary key,
  value      jsonb not null,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
create trigger catering_settings_updated_at before update on public.catering_settings
  for each row execute function private.set_updated_at();

insert into public.catering_settings (key, value) values
  -- Minimum notice: one business day (closed days such as Sunday do not count).
  ('min_lead_business_days',     '1'),
  ('response_sla_business_hours','4'),
  -- Every alert goes to catering@ for now; per-location overrides can be added
  -- as { "ossining": ["..."] } later without a code change.
  ('alert_recipients',           '{"default": ["catering@cravinjc.com"]}'),
  ('review_links',               '{}'),
  ('reply_from_name',            '"Cravin Jamaican Cuisine Catering"'),
  ('reply_to',                   '"catering@cravinjc.com"')
on conflict (key) do nothing;

-- ---------- Customer roll-up (derived, never stored) ----------
-- security_invoker so the caller's RLS on the underlying tables applies.
create view public.catering_customer_stats with (security_invoker = true) as
select
  c.id as customer_id,
  count(l.id) filter (where l.stage <> 'spam')                          as lead_count,
  count(l.id) filter (where l.stage in ('confirmed', 'completed'))      as won_count,
  coalesce(sum(coalesce(l.final_cents, l.quoted_cents))
    filter (where l.stage in ('confirmed', 'completed')), 0)            as lifetime_booked_cents,
  min(l.created_at) filter (where l.stage <> 'spam')                    as first_lead_at,
  max(l.created_at) filter (where l.stage <> 'spam')                    as last_lead_at
from public.catering_customers c
left join public.catering_leads l on l.customer_id = c.id
group by c.id;

-- ---------- RLS ----------
alter table public.catering_customers   enable row level security;
alter table public.catering_leads       enable row level security;
alter table public.catering_lead_events enable row level security;
alter table public.business_closures    enable row level security;
alter table public.catering_settings    enable row level security;

create policy "catering_customers_read"   on public.catering_customers for select
  using (private.is_catering_staff());
create policy "catering_customers_insert" on public.catering_customers for insert
  with check (private.is_catering_staff());
create policy "catering_customers_update" on public.catering_customers for update
  using (private.is_catering_staff()) with check (private.is_catering_staff());

create policy "catering_leads_read"   on public.catering_leads for select
  using (private.is_catering_staff());
create policy "catering_leads_insert" on public.catering_leads for insert
  with check (private.is_catering_staff());
create policy "catering_leads_update" on public.catering_leads for update
  using (private.is_catering_staff()) with check (private.is_catering_staff());

-- Staff add timeline entries as themselves. `created` and `alert_sent` come only
-- from the system (service role). Nobody may update or delete an event.
create policy "catering_lead_events_read" on public.catering_lead_events for select
  using (private.is_catering_staff());
create policy "catering_lead_events_insert" on public.catering_lead_events for insert
  with check (
    private.is_catering_staff()
    and actor_id = auth.uid()
    and type in ('note', 'call_logged', 'stage_change', 'field_change', 'email_sent')
  );

create policy "business_closures_read"  on public.business_closures for select
  using (private.is_catering_staff());
create policy "business_closures_write" on public.business_closures for all
  using (private.is_owner()) with check (private.is_owner());

create policy "catering_settings_read"  on public.catering_settings for select
  using (private.is_catering_staff());
create policy "catering_settings_write" on public.catering_settings for update
  using (private.is_owner()) with check (private.is_owner());

-- ---------- Grants (least privilege, matching 0005/0006/0007) ----------
revoke all on public.catering_customers, public.catering_leads, public.catering_lead_events,
  public.business_closures, public.catering_settings, public.catering_customer_stats
from anon;
revoke all on public.catering_customers, public.catering_leads, public.catering_lead_events,
  public.business_closures, public.catering_settings, public.catering_customer_stats
from authenticated;

grant select, insert, update on public.catering_customers   to authenticated;
grant select, insert, update on public.catering_leads       to authenticated;
grant select, insert         on public.catering_lead_events to authenticated;
grant select, insert, update, delete on public.business_closures to authenticated;
grant select, update         on public.catering_settings    to authenticated;
grant select                 on public.catering_customer_stats to authenticated;

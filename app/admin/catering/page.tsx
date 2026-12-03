import Link from 'next/link';
import { requireCateringStaff } from '@/lib/admin-auth';
import { AdminBreadcrumb } from '@/components/admin/AdminBreadcrumb';
import { loadCateringRules } from '@/lib/catering-server';
import { addDays, nyParts } from '@/lib/business-days';
import { locations } from '@/lib/site-data';
import {
  STAGES,
  ageLabel,
  formatCents,
  formatEventDate,
  leadBadges,
  leadValueCents,
  locationLabel,
  isStage,
  labelOf,
  type Badge,
  type Stage,
} from '@/lib/catering';
import { CateringNav } from './CateringNav';
import { BadgeList } from './BadgeList';
import { StageSection } from './StageSection';
import { BULK_FORM_ID, BulkBar } from './BulkBar';

export const dynamic = 'force-dynamic';

interface BoardLead {
  id: string;
  stage: Stage;
  location: string | null;
  event_date: string | null;
  guest_count: number | null;
  cart_total_cents: number | null;
  quoted_cents: number | null;
  final_cents: number | null;
  created_at: string;
  not_verified: boolean;
  customer: { full_name: string; company: string | null } | null;
}

type Search = {
  location?: string;
  stage?: string;
  from?: string;
  to?: string;
  needs?: string;
  unverified?: string;
};

export default async function CateringBoardPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { supabase, user, profile } = await requireCateringStaff();
  const sp = await searchParams;

  // A catering manager tied to specific stores opens on those stores; ?location=all shows everything.
  const { data: me } = await supabase.from('profiles').select('*').eq('id', user.id).single();
  const myStores: string[] = Array.isArray(me?.catering_locations) ? me.catering_locations : [];
  const locationFilter = sp.location ?? (myStores.length ? myStores.join(',') : 'all');
  const stores = locationFilter === 'all' ? [] : locationFilter.split(',').filter(Boolean);

  let query = supabase
    .from('catering_leads')
    .select(
      'id, stage, location, event_date, guest_count, cart_total_cents, quoted_cents, final_cents, created_at, not_verified, customer:catering_customers(full_name, company)',
    )
    .order('created_at', { ascending: false })
    .limit(500);
  if (stores.length) {
    const named = stores.filter((s) => s !== 'none');
    const parts = [...(named.length ? [`location.in.(${named.join(',')})`] : []), ...(stores.includes('none') ? ['location.is.null'] : [])];
    query = query.or(parts.join(','));
  }
  if (sp.from) query = query.gte('event_date', sp.from);
  if (sp.to) query = query.lte('event_date', sp.to);
  if (sp.unverified) query = query.eq('not_verified', true);

  // The stage is picked with the chips under the filters. The query leaves it out so every
  // chip can show its count for the other filters; the list below shows just the picked stage.
  const [{ data, error }, rules] = await Promise.all([query, loadCateringRules(supabase)]);
  const now = new Date();
  const base = ((data ?? []) as unknown as BoardLead[]).map((l) => ({
    ...l,
    badges: leadBadges(l, now, rules.settings, rules.closures),
  }));
  const needsReply = (l: (typeof base)[number]) => l.badges.some((b) => b.kind === 'needs-reply');
  const stage = sp.stage && isStage(sp.stage) ? sp.stage : null;
  const scoped = sp.needs ? base.filter(needsReply) : base;
  const leads = stage ? scoped.filter((l) => l.stage === stage) : scoped.filter((l) => l.stage !== 'spam');
  const stageCounts = new Map(STAGES.map((s) => [s.value, scoped.filter((l) => l.stage === s.value).length]));
  const openCount = scoped.filter((l) => l.stage !== 'spam').length;

  // Summary tiles: every non-spam lead for this location and date range, whatever stage is picked.
  // Old orders that are not verified stay out of the money totals until someone checks them.
  const all = base.filter((l) => l.stage !== 'spam');
  const verified = all.filter((l) => !l.not_verified);
  const unverifiedCount = all.length - verified.length;
  const needsReplyCount = all.filter(needsReply).length;
  const pipeline = verified
    .filter((l) => l.stage === 'new' || l.stage === 'contacted' || l.stage === 'quoted')
    .reduce((sum, l) => sum + (l.quoted_cents ?? l.cart_total_cents ?? 0), 0);
  // Booked = confirmed + completed. Actual is the final amount; the estimate is
  // what we expected going in (the quote, or the website cart).
  const won = verified.filter((l) => l.stage === 'confirmed' || l.stage === 'completed');
  const bookedActual = won.reduce((sum, l) => sum + (l.final_cents ?? l.quoted_cents ?? l.cart_total_cents ?? 0), 0);
  const bookedEstimate = won.reduce((sum, l) => sum + (l.quoted_cents ?? l.cart_total_cents ?? 0), 0);
  const today = nyParts(now).ymd;
  const twoWeeks = addDays(today, 14);
  const upcoming = all.filter(
    (l) => (l.stage === 'confirmed' || l.stage === 'quoted') && l.event_date && l.event_date >= today && l.event_date <= twoWeeks,
  ).length;

  /** This page with the current filters and the given stage (null = all but spam). */
  const stageHref = (value: Stage | null) => {
    const p = new URLSearchParams();
    if (sp.location) p.set('location', sp.location);
    if (value) p.set('stage', value);
    if (sp.from) p.set('from', sp.from);
    if (sp.to) p.set('to', sp.to);
    if (sp.needs) p.set('needs', '1');
    if (sp.unverified) p.set('unverified', '1');
    const q = p.toString();
    return `/admin/catering${q ? `?${q}` : ''}`;
  };

  const filteredOtherwise = Boolean(sp.from || sp.to || sp.needs || sp.unverified || (sp.location && sp.location !== 'all'));
  const filtered = Boolean(stage) || filteredOtherwise;

  return (
    <main className="admin-wrap catering-wrap">
      <AdminBreadcrumb trail={[{ label: 'Admin', href: '/admin' }, { label: 'Catering' }]} />
      <div className="admin-page-head">
        <div>
          <h1>Catering</h1>
          <p className="admin-hint">Every catering request, newest first, grouped by stage.</p>
        </div>
      </div>
      <CateringNav active="leads" isOwner={profile.role === 'owner'} />

      <div className="admin-stat-row catering-stats">
        <Link
          href="/admin/catering?needs=1&location=all"
          className={`admin-stat catering-stat-link${needsReplyCount ? ' catering-stat-urgent' : ''}`}
        >
          <span className="admin-stat-num">{needsReplyCount}</span>
          <span className="admin-stat-label">Need a reply</span>
        </Link>
        <div className="admin-stat admin-stat-accent">
          <span className="admin-stat-num">{formatCents(pipeline) || '$0'}</span>
          <span className="admin-stat-label">Open pipeline</span>
        </div>
        <div className="admin-stat">
          <span className="admin-stat-num">{formatCents(bookedActual) || '$0'}</span>
          <span className="admin-stat-label">Booked, actual</span>
          {bookedEstimate !== bookedActual && bookedEstimate > 0 && (
            <span className="catering-stat-sub">Estimated {formatCents(bookedEstimate)}</span>
          )}
        </div>
        <div className="admin-stat">
          <span className="admin-stat-num">{upcoming}</span>
          <span className="admin-stat-label">Events next 14 days</span>
        </div>
      </div>

      <form className="catering-filters" method="get">
        <label>
          Location
          <select name="location" defaultValue={locationFilter.includes(',') ? 'all' : locationFilter}>
            <option value="all">All locations</option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.shortName}
              </option>
            ))}
            <option value="none">No location chosen</option>
          </select>
        </label>
        {stage && <input type="hidden" name="stage" value={stage} />}
        <label>
          Event from
          <input type="date" name="from" defaultValue={sp.from ?? ''} />
        </label>
        <label>
          Event to
          <input type="date" name="to" defaultValue={sp.to ?? ''} />
        </label>
        <label className="catering-filter-check">
          <input type="checkbox" name="needs" value="1" defaultChecked={Boolean(sp.needs)} />
          Needs reply
        </label>
        <label className="catering-filter-check">
          <input type="checkbox" name="unverified" value="1" defaultChecked={Boolean(sp.unverified)} />
          Old orders not verified
        </label>
        <div className="catering-filter-actions">
          <button type="submit" className="btn btn-warm">
            Apply
          </button>
          {filtered && (
            <Link href="/admin/catering?location=all" className="admin-mini">
              Clear
            </Link>
          )}
        </div>
      </form>

      <div className="catering-stage-chips" role="tablist" aria-label="Show leads by stage">
        <Link href={stageHref(null)} role="tab" aria-selected={!stage} className={`catering-stage-chip${!stage ? ' is-active' : ''}`}>
          All <strong>{openCount}</strong>
        </Link>
        {STAGES.map((s) => {
          const n = stageCounts.get(s.value) ?? 0;
          const active = stage === s.value;
          return (
            <Link
              key={s.value}
              href={stageHref(s.value)}
              role="tab"
              aria-selected={active}
              className={`catering-stage-chip${active ? ' is-active' : n ? '' : ' is-empty'}${s.value === 'spam' ? ' is-spam' : ''}`}
            >
              {s.label} <strong>{n}</strong>
            </Link>
          );
        })}
      </div>
      {unverifiedCount > 0 && !sp.unverified && (
        <p className="admin-hint">
          {unverifiedCount} old {unverifiedCount === 1 ? 'order is' : 'orders are'} not verified yet and left out of the totals
          above. <Link href="/admin/catering?location=all&unverified=1">Show them</Link>
        </p>
      )}
      {myStores.length > 0 && !sp.location && (
        <p className="admin-hint">
          Showing your stores: {myStores.map((s) => locationLabel(s)).join(', ')}. <Link href="/admin/catering?location=all">Show all</Link>
        </p>
      )}

      {error ? (
        <p className="admin-error">Could not load leads: {error.message}</p>
      ) : leads.length === 0 ? (
        <div className="admin-empty">
          <p>
            {stage && !filteredOtherwise
              ? `No ${labelOf(STAGES, stage).toLowerCase()} leads.`
              : filtered
                ? 'No leads match these filters.'
                : 'No catering requests yet. They show up here within seconds of someone submitting the catering form.'}
          </p>
        </div>
      ) : (
        <div className="admin-staff-directory">
          {stage ? (
            <div className="admin-list">
              {leads.map((l) => (
                <LeadRow key={l.id} lead={l} now={now} />
              ))}
            </div>
          ) : (
            STAGES.map((s) => {
              const members = leads.filter((l) => l.stage === s.value);
              if (!members.length) return null;
              return (
                <StageSection
                  key={s.value}
                  stage={s.value}
                  label={s.label}
                  count={members.length}
                  defaultOpen={Boolean(stage) || !['completed', 'lost', 'spam'].includes(s.value)}
                >
                  {members.map((l) => (
                    <LeadRow key={l.id} lead={l} now={now} />
                  ))}
                </StageSection>
              );
            })
          )}
          <BulkBar shown={leads.length} />
        </div>
      )}
    </main>
  );
}

function LeadRow({ lead, now }: { lead: BoardLead & { badges: Badge[] }; now: Date }) {
  const value = leadValueCents(lead);
  const estimate = lead.quoted_cents ?? lead.cart_total_cents;
  const name = lead.customer?.full_name ?? 'Unknown';
  return (
    <div className="catering-row-wrap">
      <input
        type="checkbox"
        name="ids"
        value={lead.id}
        form={BULK_FORM_ID}
        className="catering-row-check"
        aria-label={`Tick ${name}`}
      />
      <Link href={`/admin/catering/${lead.id}`} className="admin-list-row admin-list-link catering-row">
        <div className="admin-list-main">
          <div className="admin-list-title">
            {name}
            {lead.customer?.company && <span className="catering-company">{lead.customer.company}</span>}
            {lead.not_verified && <span className="catering-unverified-tag">Not verified</span>}
          </div>
          <div className="admin-list-meta">
            {locationLabel(lead.location)} · {formatEventDate(lead.event_date)}
            {lead.guest_count ? ` · ${lead.guest_count} guests` : ''}
            {` · ${ageLabel(lead.created_at, now)} ago`}
          </div>
          {lead.badges.length > 0 && <BadgeList badges={lead.badges} />}
        </div>
        <div className="catering-row-value">
          {value ? (
            <>
              <strong>{formatCents(value.cents)}</strong>
              <span>
                {value.basis === 'final'
                  ? lead.stage === 'completed'
                    ? 'actual'
                    : 'final'
                  : value.basis === 'quote'
                    ? 'quoted'
                    : 'estimate'}
              </span>
              {value.basis === 'final' && estimate !== null && estimate !== value.cents && (
                <span className="catering-row-estimate">Estimated {formatCents(estimate)}</span>
              )}
            </>
          ) : (
            <span>No price yet</span>
          )}
        </div>
      </Link>
    </div>
  );
}

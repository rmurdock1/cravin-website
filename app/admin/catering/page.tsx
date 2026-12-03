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
import { BoardToolbar, SELECT_FORM_ID, SelectAllBox } from './Selection';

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
  customer: { full_name: string; company: string | null; email: string | null } | null;
}

type Search = {
  location?: string;
  stage?: string;
  from?: string;
  to?: string;
  needs?: string;
  q?: string;
  /** Old links: ?unverified=1 now opens the "Old orders to check" tab. */
  unverified?: string;
};

/** What the list shows: one stage, the old orders to check, or (null) every active request. */
type View = Stage | 'old' | null;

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
      'id, stage, location, event_date, guest_count, cart_total_cents, quoted_cents, final_cents, created_at, not_verified, customer:catering_customers(full_name, company, email)',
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

  // The view is picked with the tabs. The query leaves it out so every tab can
  // show its count for the other filters; the list below shows just the picked view.
  const [{ data, error }, rules] = await Promise.all([query, loadCateringRules(supabase)]);
  const now = new Date();
  const base = ((data ?? []) as unknown as BoardLead[]).map((l) => ({
    ...l,
    badges: leadBadges(l, now, rules.settings, rules.closures),
  }));
  const needsReply = (l: (typeof base)[number]) => l.badges.some((b) => b.kind === 'needs-reply');
  const view: View = sp.stage === 'old' || (!sp.stage && sp.unverified) ? 'old' : sp.stage && isStage(sp.stage) ? sp.stage : null;
  const q = (sp.q ?? '').trim().toLowerCase();
  const matches = (l: BoardLead) =>
    !q || [l.customer?.full_name, l.customer?.company, l.customer?.email].some((v) => v?.toLowerCase().includes(q));
  const scoped = base.filter((l) => matches(l) && (!sp.needs || needsReply(l)));

  // Old orders that are not verified sit in their own tab, like spam, so the
  // stage tabs only hold live requests.
  const isOld = (l: BoardLead) => l.not_verified && l.stage !== 'spam';
  const live = scoped.filter((l) => !isOld(l));
  const old = scoped.filter(isOld);
  const stageCounts = new Map(STAGES.map((s) => [s.value, live.filter((l) => l.stage === s.value).length]));
  const activeCount = live.filter((l) => l.stage !== 'spam').length;
  const leads =
    view === 'old' ? old : view ? live.filter((l) => l.stage === view) : live.filter((l) => l.stage !== 'spam');

  // Summary tiles: every non-spam lead for this location and date range, whatever view is picked.
  // Old orders that are not verified stay out of the money totals until someone checks them.
  const all = base.filter((l) => l.stage !== 'spam');
  const verified = all.filter((l) => !l.not_verified);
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
  const upcoming = verified.filter(
    (l) => (l.stage === 'confirmed' || l.stage === 'quoted') && l.event_date && l.event_date >= today && l.event_date <= twoWeeks,
  ).length;

  /** This page with the current filters and the given view. */
  const viewHref = (value: View) => {
    const p = new URLSearchParams();
    if (sp.location) p.set('location', sp.location);
    if (value) p.set('stage', value);
    if (sp.from) p.set('from', sp.from);
    if (sp.to) p.set('to', sp.to);
    if (sp.needs) p.set('needs', '1');
    if (sp.q) p.set('q', sp.q);
    const s = p.toString();
    return `/admin/catering${s ? `?${s}` : ''}`;
  };

  const filterCount = [sp.from, sp.to, sp.needs, sp.location && sp.location !== 'all' ? sp.location : ''].filter(Boolean).length;
  const filteredOtherwise = Boolean(filterCount || q);
  const tabs: { value: View; label: string; count: number; quiet?: boolean }[] = [
    { value: null, label: 'Active', count: activeCount },
    ...STAGES.filter((s) => s.value !== 'spam').map((s) => ({ value: s.value as View, label: s.label, count: stageCounts.get(s.value) ?? 0 })),
    ...(old.length || view === 'old' ? [{ value: 'old' as View, label: 'Old orders to check', count: old.length, quiet: true }] : []),
    { value: 'spam', label: 'Spam', count: stageCounts.get('spam') ?? 0, quiet: true },
  ];
  const grouped = view === null || view === 'old';

  return (
    <main className="admin-wrap catering-wrap">
      <AdminBreadcrumb trail={[{ label: 'Admin', href: '/admin' }, { label: 'Catering' }]} />
      <div className="admin-page-head catering-head">
        <div>
          <h1>Catering</h1>
          <p className="admin-hint">Every catering request, newest first.</p>
        </div>
        <div className="catering-head-actions">
          <form className="catering-search-form" method="get">
            {view && <input type="hidden" name="stage" value={view} />}
            <input
              type="search"
              name="q"
              defaultValue={sp.q ?? ''}
              placeholder="Search name or company"
              aria-label="Search requests"
              className="catering-search-input"
            />
            <details className="catering-filter-menu">
              <summary className="btn btn-outline btn-sm">Filters{filterCount ? ` (${filterCount})` : ''}</summary>
              <div className="catering-filter-panel">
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
                  Needs reply only
                </label>
                <div className="catering-filter-actions">
                  <button type="submit" className="btn btn-warm btn-sm">
                    Apply
                  </button>
                  {filteredOtherwise && (
                    <Link href={`/admin/catering?location=all${view ? `&stage=${view}` : ''}`} className="admin-mini">
                      Clear
                    </Link>
                  )}
                </div>
              </div>
            </details>
          </form>
          <Link href="/admin/catering/new" className="btn btn-warm btn-sm">
            + Add order
          </Link>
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
        <div className="admin-stat">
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

      <BoardToolbar oldOrders={view === 'old'}>
        <div className="catering-view-tabs" role="navigation" aria-label="Show requests by stage">
          {tabs.map((t, i) => {
            const active = view === t.value;
            return (
              <span key={t.value ?? 'active'} className="catering-view-tab-wrap">
                {t.quiet && !tabs[i - 1]?.quiet && <span className="catering-view-divider" aria-hidden="true" />}
                <Link
                  href={viewHref(t.value)}
                  aria-current={active ? 'page' : undefined}
                  className={`catering-view-tab${active ? ' is-active' : t.count ? '' : ' is-empty'}`}
                >
                  {t.label}
                  <span className="catering-view-count">{t.count}</span>
                </Link>
              </span>
            );
          })}
        </div>
      </BoardToolbar>

      {view === 'old' && (
        <p className="catering-view-note">
          These came from the old form system. They stay out of every total until someone checks them. Open one to check it
          against the invoice, or tick several to move them to the right stage or mark them verified together.
        </p>
      )}
      {myStores.length > 0 && !sp.location && (
        <p className="admin-hint catering-gap-sm">
          Showing your stores: {myStores.map((s) => locationLabel(s)).join(', ')}. <Link href="/admin/catering?location=all">Show all</Link>
        </p>
      )}

      {error ? (
        <p className="admin-error">Could not load requests: {error.message}</p>
      ) : leads.length === 0 ? (
        <div className="admin-empty">
          <p>
            {filteredOtherwise
              ? 'No requests match these filters.'
              : view === 'old'
                ? 'Every old order has been checked.'
                : view
                  ? `No ${labelOf(STAGES, view).toLowerCase()} requests.`
                  : 'No active catering requests. New ones show up here within seconds of someone submitting the catering form.'}
          </p>
        </div>
      ) : (
        <div className="catering-board" role="table" aria-label="Catering requests">
          <div className="catering-trow catering-thead" role="row">
            <SelectAllBox />
            <div className="catering-tcells">
              <span role="columnheader">Customer</span>
              <span role="columnheader">Event</span>
              <span role="columnheader">Needs attention</span>
              <span role="columnheader" className="c-num">
                Value
              </span>
              <span role="columnheader" className="c-num">
                Age
              </span>
            </div>
          </div>
          {grouped
            ? STAGES.map((s) => {
                const members = leads.filter((l) => l.stage === s.value);
                if (!members.length) return null;
                return (
                  <StageSection
                    key={s.value}
                    stage={`${view ?? 'active'}-${s.value}`}
                    label={s.label}
                    count={members.length}
                    defaultOpen={view === 'old' || !['completed', 'lost'].includes(s.value)}
                  >
                    {members.map((l) => (
                      <LeadRow key={l.id} lead={l} now={now} />
                    ))}
                  </StageSection>
                );
              })
            : leads.map((l) => <LeadRow key={l.id} lead={l} now={now} />)}
        </div>
      )}
    </main>
  );
}

function LeadRow({ lead, now }: { lead: BoardLead & { badges: Badge[] }; now: Date }) {
  const value = leadValueCents(lead);
  const estimate = lead.quoted_cents ?? lead.cart_total_cents;
  const name = lead.customer?.full_name ?? 'Unknown';
  const place = [lead.location ? locationLabel(lead.location) : 'No store', lead.guest_count ? `${lead.guest_count} guests` : null]
    .filter(Boolean)
    .join(' · ');
  return (
    <div className="catering-trow" role="row">
      <input type="checkbox" name="ids" value={lead.id} form={SELECT_FORM_ID} className="catering-row-check" aria-label={`Select ${name}`} />
      <Link href={`/admin/catering/${lead.id}`} className="catering-tcells">
        <span className="c-main">
          <strong>{name}</strong>
          {lead.customer?.company && <span>{lead.customer.company}</span>}
        </span>
        <span className="c-main">
          <strong className={lead.event_date ? undefined : 'c-dim'}>{formatEventDate(lead.event_date)}</strong>
          <span>{place}</span>
        </span>
        <span className="c-flags">{lead.badges.length > 0 && <BadgeList badges={lead.badges} />}</span>
        <span className="c-num">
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
                    : 'cart'}
              </span>
              {value.basis === 'final' && estimate !== null && estimate !== value.cents && (
                <span>Est. {formatCents(estimate)}</span>
              )}
            </>
          ) : (
            <span>No price yet</span>
          )}
        </span>
        <span className="c-num c-age" title={new Date(lead.created_at).toLocaleString('en-US', { timeZone: 'America/New_York' })}>
          {ageLabel(lead.created_at, now)}
        </span>
      </Link>
    </div>
  );
}

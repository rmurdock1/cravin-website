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
  type Badge,
  type Stage,
} from '@/lib/catering';
import { CateringNav } from './CateringNav';
import { BadgeList } from './BadgeList';
import { StageSection } from './StageSection';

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
  customer: { full_name: string; company: string | null } | null;
}

type Search = { location?: string; stage?: string; from?: string; to?: string; needs?: string };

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
      'id, stage, location, event_date, guest_count, cart_total_cents, quoted_cents, final_cents, created_at, customer:catering_customers(full_name, company)'
    )
    .order('created_at', { ascending: false })
    .limit(500);
  if (stores.length) {
    const named = stores.filter((s) => s !== 'none');
    const parts = [...(named.length ? [`location.in.(${named.join(',')})`] : []), ...(stores.includes('none') ? ['location.is.null'] : [])];
    query = query.or(parts.join(','));
  }
  if (sp.stage && isStage(sp.stage)) query = query.eq('stage', sp.stage);
  else query = query.neq('stage', 'spam');
  if (sp.from) query = query.gte('event_date', sp.from);
  if (sp.to) query = query.lte('event_date', sp.to);

  const [{ data, error }, rules, { count: spamCount }] = await Promise.all([
    query,
    loadCateringRules(supabase),
    supabase.from('catering_leads').select('id', { count: 'exact', head: true }).eq('stage', 'spam'),
  ]);
  const now = new Date();
  const all = ((data ?? []) as unknown as BoardLead[]).map((l) => ({
    ...l,
    badges: leadBadges(l, now, rules.settings, rules.closures),
  }));
  const leads = sp.needs ? all.filter((l) => l.badges.some((b) => b.kind === 'needs-reply')) : all;

  // Summary strip (same definitions as docs/catering-metrics.md once Phase 3 lands).
  const needsReplyCount = all.filter((l) => l.badges.some((b) => b.kind === 'needs-reply')).length;
  const pipeline = all
    .filter((l) => l.stage === 'new' || l.stage === 'contacted' || l.stage === 'quoted')
    .reduce((sum, l) => sum + (l.quoted_cents ?? l.cart_total_cents ?? 0), 0);
  // Booked = confirmed + completed. Actual is the final amount; the estimate is
  // what we expected going in (the quote, or the website cart).
  const won = all.filter((l) => l.stage === 'confirmed' || l.stage === 'completed');
  const bookedActual = won.reduce((sum, l) => sum + (l.final_cents ?? l.quoted_cents ?? l.cart_total_cents ?? 0), 0);
  const bookedEstimate = won.reduce((sum, l) => sum + (l.quoted_cents ?? l.cart_total_cents ?? 0), 0);
  const stageCounts = new Map(STAGES.map((s) => [s.value, all.filter((l) => l.stage === s.value).length]));
  const today = nyParts(now).ymd;
  const twoWeeks = addDays(today, 14);
  const upcoming = all.filter(
    (l) => (l.stage === 'confirmed' || l.stage === 'quoted') && l.event_date && l.event_date >= today && l.event_date <= twoWeeks
  ).length;

  const filtered = Boolean(sp.stage || sp.from || sp.to || sp.needs || (sp.location && sp.location !== 'all'));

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
        <Link href="/admin/catering?needs=1&location=all" className={`admin-stat catering-stat-link${needsReplyCount ? ' catering-stat-urgent' : ''}`}>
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

      <div className="catering-stage-chips" role="navigation" aria-label="Leads by stage">
        {STAGES.filter((s) => s.value !== 'spam').map((s) => {
          const n = stageCounts.get(s.value) ?? 0;
          return (
            <a key={s.value} href={`#stage-${s.value}`} className={`catering-stage-chip${n ? '' : ' is-empty'}`}>
              {s.label} <strong>{n}</strong>
            </a>
          );
        })}
        <Link href="/admin/catering?stage=spam&location=all" className={`catering-stage-chip${spamCount ? '' : ' is-empty'}`}>
          Spam <strong>{spamCount ?? 0}</strong>
        </Link>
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
        <label>
          Stage
          <select name="stage" defaultValue={sp.stage ?? ''}>
            <option value="">All but spam</option>
            {STAGES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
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
          Needs reply
        </label>
        <div className="catering-filter-actions">
          <button type="submit" className="btn btn-warm">Apply</button>
          {filtered && (
            <Link href="/admin/catering?location=all" className="admin-mini">
              Clear
            </Link>
          )}
        </div>
      </form>
      {myStores.length > 0 && !sp.location && (
        <p className="admin-hint">
          Showing your stores: {myStores.map((s) => locationLabel(s)).join(', ')}.{' '}
          <Link href="/admin/catering?location=all">Show all</Link>
        </p>
      )}

      {error ? (
        <p className="admin-error">Could not load leads: {error.message}</p>
      ) : leads.length === 0 ? (
        <div className="admin-empty">
          <p>{filtered ? 'No leads match these filters.' : 'No catering requests yet. They show up here within seconds of someone submitting the catering form.'}</p>
        </div>
      ) : (
        <div className="admin-staff-directory">
          {STAGES.map((s) => {
            const members = leads.filter((l) => l.stage === s.value);
            if (!members.length) return null;
            return (
              <StageSection
                key={s.value}
                stage={s.value}
                label={s.label}
                count={members.length}
                defaultOpen={Boolean(sp.stage) || !['completed', 'lost', 'spam'].includes(s.value)}
              >
                {members.map((l) => (
                  <LeadRow key={l.id} lead={l} now={now} />
                ))}
              </StageSection>
            );
          })}
        </div>
      )}
    </main>
  );
}

function LeadRow({ lead, now }: { lead: BoardLead & { badges: Badge[] }; now: Date }) {
  const value = leadValueCents(lead);
  const estimate = lead.quoted_cents ?? lead.cart_total_cents;
  return (
    <Link href={`/admin/catering/${lead.id}`} className="admin-list-row admin-list-link catering-row">
      <div className="admin-list-main">
        <div className="admin-list-title">
          {lead.customer?.full_name ?? 'Unknown'}
          {lead.customer?.company && <span className="catering-company">{lead.customer.company}</span>}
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
              {value.basis === 'final' ? (lead.stage === 'completed' ? 'actual' : 'final') : value.basis === 'quote' ? 'quoted' : 'estimate'}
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
  );
}

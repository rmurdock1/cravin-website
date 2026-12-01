import Link from 'next/link';
import { requireCateringStaff } from '@/lib/admin-auth';
import { AdminBreadcrumb } from '@/components/admin/AdminBreadcrumb';
import { formatCents, formatDateTime } from '@/lib/catering';
import { groupByBusiness } from '@/lib/catering-business';
import { CateringNav } from '../CateringNav';

export const dynamic = 'force-dynamic';

interface CustomerRow {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  marketing_opt_in: boolean;
  created_at: string;
}

interface Stats {
  customer_id: string;
  lead_count: number;
  won_count: number;
  lifetime_booked_cents: number;
  last_lead_at: string | null;
}

type Search = { q?: string; view?: string; spam?: string; deleted?: string };

export default async function CustomersPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { supabase, profile } = await requireCateringStaff();
  const sp = await searchParams;
  const q = (sp.q ?? '').trim().slice(0, 100);
  const view = sp.view === 'businesses' ? 'businesses' : 'people';
  const showSpam = sp.spam === '1';

  let query = supabase
    .from('catering_customers')
    .select('id, full_name, email, phone, company, marketing_opt_in, created_at')
    .order('created_at', { ascending: false })
    .limit(1000);
  if (q) {
    // Strip characters that have meaning in a PostgREST filter.
    const term = q.replace(/[%,()*\\]/g, ' ');
    query = query.or(`full_name.ilike.%${term}%,company.ilike.%${term}%,email.ilike.%${term}%,phone.ilike.%${term}%`);
  }
  const [{ data, error }, { data: statRows }, { data: leadRows }] = await Promise.all([
    query,
    supabase.from('catering_customer_stats').select('customer_id, lead_count, won_count, lifetime_booked_cents, last_lead_at'),
    supabase.from('catering_leads').select('customer_id').limit(5000),
  ]);
  const stats = new Map(((statRows ?? []) as Stats[]).map((s) => [s.customer_id, s]));
  // lead_count leaves out spam, so someone with requests but a lead_count of 0 only ever sent spam.
  const hasAnyLead = new Set(((leadRows ?? []) as { customer_id: string }[]).map((l) => l.customer_id));
  const spamOnly = (c: CustomerRow) => hasAnyLead.has(c.id) && !(stats.get(c.id)?.lead_count ?? 0);
  const lastActivity = (c: CustomerRow) => stats.get(c.id)?.last_lead_at ?? c.created_at;

  const everyone = (data ?? []) as CustomerRow[];
  const hiddenCount = everyone.filter(spamOnly).length;
  const customers = everyone.filter((c) => showSpam || !spamOnly(c)).sort((a, b) => lastActivity(b).localeCompare(lastActivity(a)));

  const businesses = groupByBusiness(customers)
    .map((b) => {
      const s = b.contacts.map((c) => stats.get(c.id));
      return {
        ...b,
        requests: s.reduce((n, x) => n + (x?.lead_count ?? 0), 0),
        booked: s.reduce((n, x) => n + (x?.won_count ?? 0), 0),
        bookedCents: s.reduce((n, x) => n + (x?.lifetime_booked_cents ?? 0), 0),
        last: b.contacts.map(lastActivity).sort().at(-1) ?? '',
      };
    })
    .sort((a, b) => b.requests - a.requests || b.last.localeCompare(a.last));

  const href = (over: Partial<Search>) => {
    const p = new URLSearchParams();
    const next = { q: q || undefined, view: view === 'businesses' ? 'businesses' : undefined, spam: showSpam ? '1' : undefined, ...over };
    for (const [k, v] of Object.entries(next)) if (v) p.set(k, v);
    const s = p.toString();
    return `/admin/catering/customers${s ? `?${s}` : ''}`;
  };

  return (
    <main className="admin-wrap catering-wrap">
      <AdminBreadcrumb
        trail={[
          { label: 'Admin', href: '/admin' },
          { label: 'Catering', href: '/admin/catering' },
          { label: 'Customers' },
        ]}
      />
      <h1>Catering customers</h1>
      <p className="admin-hint">Everyone who has asked for catering, most recent request first.</p>
      <CateringNav active="customers" isOwner={profile.role === 'owner'} />

      {sp.deleted && <p className="admin-hint catering-flash">Customer deleted.</p>}

      <div className="catering-view-toggle" role="tablist" aria-label="View">
        <Link href={href({ view: undefined })} className={view === 'people' ? 'is-active' : ''} role="tab" aria-selected={view === 'people'}>
          People <strong>{customers.length}</strong>
        </Link>
        <Link
          href={href({ view: 'businesses' })}
          className={view === 'businesses' ? 'is-active' : ''}
          role="tab"
          aria-selected={view === 'businesses'}
        >
          Businesses <strong>{businesses.length}</strong>
        </Link>
      </div>

      <form className="catering-filters" method="get">
        {view === 'businesses' && <input type="hidden" name="view" value="businesses" />}
        {showSpam && <input type="hidden" name="spam" value="1" />}
        <label className="catering-search">
          Search
          <input type="search" name="q" defaultValue={q} placeholder="Name, company, email or phone" />
        </label>
        <div className="catering-filter-actions">
          <button type="submit" className="btn btn-warm">Search</button>
          {q && (
            <Link href={href({ q: undefined })} className="admin-mini">
              Clear
            </Link>
          )}
        </div>
      </form>

      {hiddenCount > 0 && (
        <p className="admin-hint">
          {showSpam ? (
            <>
              Including {hiddenCount} {hiddenCount === 1 ? 'person' : 'people'} whose requests are all spam.{' '}
              <Link href={href({ spam: undefined })}>Hide them</Link>
            </>
          ) : (
            <>
              {hiddenCount} {hiddenCount === 1 ? 'person is' : 'people are'} hidden because all of their requests are marked Spam.{' '}
              <Link href={href({ spam: '1' })}>Show them</Link>
            </>
          )}
        </p>
      )}

      {error ? (
        <p className="admin-error">Could not load customers: {error.message}</p>
      ) : view === 'businesses' ? (
        businesses.length === 0 ? (
          <div className="admin-empty">
            <p>
              {q
                ? 'No businesses match that search.'
                : 'No businesses yet. A business shows up here when a customer gives a company name or writes from a work email.'}
            </p>
          </div>
        ) : (
          <>
            <p className="admin-hint">
              Contacts grouped by company name, or by work email when no company was given. Use it to spot repeat businesses for
              follow ups and specials.
            </p>
            <div className="admin-list">
              {businesses.map((b) => (
                <div key={b.key} className="admin-list-row catering-row catering-business-row">
                  <div className="admin-list-main">
                    <div className="admin-list-title">
                      {b.name}
                      {b.basis === 'domain' && <span className="catering-company">work email</span>}
                    </div>
                    <div className="admin-list-meta">
                      {b.contacts.length} contact{b.contacts.length === 1 ? '' : 's'} · {b.requests} request{b.requests === 1 ? '' : 's'}
                      {b.booked ? ` · ${b.booked} booked` : ''}
                      {b.last ? ` · last ${formatDateTime(b.last)}` : ''}
                    </div>
                    <ul className="catering-business-contacts">
                      {b.contacts.map((c) => (
                        <li key={c.id}>
                          <Link href={`/admin/catering/customers/${c.id}`}>{c.full_name}</Link>
                          {c.email && <span> · {c.email}</span>}
                          {c.marketing_opt_in && <span className="catering-optin"> · opted in to specials</span>}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="catering-row-value">
                    {b.bookedCents ? (
                      <>
                        <strong>{formatCents(b.bookedCents)}</strong>
                        <span>booked</span>
                      </>
                    ) : (
                      <span>Nothing booked yet</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )
      ) : customers.length === 0 ? (
        <div className="admin-empty">
          <p>{q ? 'No customers match that search.' : 'No customers yet.'}</p>
        </div>
      ) : (
        <div className="admin-list">
          {customers.map((c) => {
            const s = stats.get(c.id);
            return (
              <Link key={c.id} href={`/admin/catering/customers/${c.id}`} className="admin-list-row admin-list-link catering-row">
                <div className="admin-list-main">
                  <div className="admin-list-title">
                    {c.full_name}
                    {c.company && <span className="catering-company">{c.company}</span>}
                  </div>
                  <div className="admin-list-meta">
                    {[c.email, c.phone].filter(Boolean).join(' · ')}
                    {s ? ` · ${s.lead_count} request${s.lead_count === 1 ? '' : 's'}` : ''}
                    {s?.won_count ? ` · ${s.won_count} booked` : ''}
                    {spamOnly(c) ? ' · spam only' : ''}
                  </div>
                </div>
                <div className="catering-row-value">
                  {s?.lifetime_booked_cents ? (
                    <>
                      <strong>{formatCents(s.lifetime_booked_cents)}</strong>
                      <span>booked</span>
                    </>
                  ) : (
                    <span>Nothing booked yet</span>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </main>
  );
}

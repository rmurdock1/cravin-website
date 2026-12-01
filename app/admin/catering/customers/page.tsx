import Link from 'next/link';
import { requireCateringStaff } from '@/lib/admin-auth';
import { AdminBreadcrumb } from '@/components/admin/AdminBreadcrumb';
import { formatCents } from '@/lib/catering';
import { CateringNav } from '../CateringNav';

export const dynamic = 'force-dynamic';

interface CustomerRow {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  created_at: string;
}

interface Stats {
  customer_id: string;
  lead_count: number;
  won_count: number;
  lifetime_booked_cents: number;
  last_lead_at: string | null;
}

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { supabase, profile } = await requireCateringStaff();
  const q = ((await searchParams).q ?? '').trim().slice(0, 100);

  let query = supabase
    .from('catering_customers')
    .select('id, full_name, email, phone, company, created_at')
    .order('created_at', { ascending: false })
    .limit(500);
  if (q) {
    // Strip characters that have meaning in a PostgREST filter.
    const term = q.replace(/[%,()*\\]/g, ' ');
    query = query.or(`full_name.ilike.%${term}%,company.ilike.%${term}%,email.ilike.%${term}%,phone.ilike.%${term}%`);
  }
  const [{ data, error }, { data: statRows }] = await Promise.all([
    query,
    supabase.from('catering_customer_stats').select('customer_id, lead_count, won_count, lifetime_booked_cents, last_lead_at'),
  ]);
  const stats = new Map(((statRows ?? []) as Stats[]).map((s) => [s.customer_id, s]));
  const customers = ((data ?? []) as CustomerRow[]).sort(
    (a, b) => (stats.get(b.id)?.last_lead_at ?? b.created_at).localeCompare(stats.get(a.id)?.last_lead_at ?? a.created_at)
  );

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

      <form className="catering-filters" method="get">
        <label className="catering-search">
          Search
          <input type="search" name="q" defaultValue={q} placeholder="Name, company, email or phone" />
        </label>
        <div className="catering-filter-actions">
          <button type="submit" className="btn btn-warm">Search</button>
          {q && (
            <Link href="/admin/catering/customers" className="admin-mini">
              Clear
            </Link>
          )}
        </div>
      </form>

      {error ? (
        <p className="admin-error">Could not load customers: {error.message}</p>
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

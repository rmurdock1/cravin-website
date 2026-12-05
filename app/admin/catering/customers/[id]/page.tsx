import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireCateringStaff } from '@/lib/admin-auth';
import { AdminBreadcrumb } from '@/components/admin/AdminBreadcrumb';
import {
  STAGES,
  formatCents,
  formatDateTime,
  formatEventDate,
  labelOf,
  leadValueCents,
  locationLabel,
  CATERING_DOC_COLUMNS,
  type CateringDocument,
  type Stage,
} from '@/lib/catering';
import { CustomerForm, DeleteCustomerButton } from '../../LeadControls';
import { Documents } from '../../Documents';

export const dynamic = 'force-dynamic';

interface CustomerLead {
  id: string;
  stage: Stage;
  location: string | null;
  event_date: string | null;
  guest_count: number | null;
  cart_total_cents: number | null;
  quoted_cents: number | null;
  final_cents: number | null;
  created_at: string;
}

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, profile } = await requireCateringStaff();

  const [{ data: customer }, { data: leadRows }, { data: stats }, { data: docRows }] = await Promise.all([
    supabase.from('catering_customers').select('*').eq('id', id).single(),
    supabase
      .from('catering_leads')
      .select('id, stage, location, event_date, guest_count, cart_total_cents, quoted_cents, final_cents, created_at')
      .eq('customer_id', id)
      .order('created_at', { ascending: false }),
    supabase.from('catering_customer_stats').select('*').eq('customer_id', id).maybeSingle(),
    supabase.from('catering_documents').select(CATERING_DOC_COLUMNS).eq('customer_id', id).order('created_at', { ascending: false }),
  ]);
  if (!customer) notFound();
  const leads = (leadRows ?? []) as CustomerLead[];
  const docs = (docRows ?? []) as CateringDocument[];
  const orderOptions = leads
    .filter((l) => l.stage !== 'spam')
    .map((l) => ({ id: l.id, label: `${labelOf(STAGES, l.stage)} order, ${formatEventDate(l.event_date)}` }));
  const phoneHref = customer.phone?.replace(/[^\d+]/g, '');

  return (
    <main className="admin-wrap catering-wrap">
      <AdminBreadcrumb
        trail={[
          { label: 'Admin', href: '/admin' },
          { label: 'Catering', href: '/admin/catering' },
          { label: 'Customers', href: '/admin/catering/customers' },
          { label: customer.full_name },
        ]}
      />
      <Link href="/admin/catering/customers" className="admin-back-link">
        ← Back to customers
      </Link>
      <div className="admin-page-head">
        <div>
          <h1>{customer.full_name}</h1>
          <p className="admin-hint">
            {customer.company ? `${customer.company} · ` : ''}Customer since {formatDateTime(customer.created_at)}
            {customer.marketing_opt_in ? ' · Opted in to specials' : ''}
          </p>
        </div>
      </div>

      <div className="catering-contact">
        {customer.phone && (
          <a className="btn btn-outline" href={`tel:${phoneHref}`}>
            Call
          </a>
        )}
        {customer.phone && (
          <a className="btn btn-outline" href={`sms:${phoneHref}`}>
            Text
          </a>
        )}
        {customer.email && (
          <a className="btn btn-outline" href={`mailto:${customer.email}`}>
            Email
          </a>
        )}
      </div>

      <div className="admin-stat-row catering-stats">
        <div className="admin-stat">
          <span className="admin-stat-num">{stats?.lead_count ?? leads.length}</span>
          <span className="admin-stat-label">Requests</span>
        </div>
        <div className="admin-stat">
          <span className="admin-stat-num">{stats?.won_count ?? 0}</span>
          <span className="admin-stat-label">Booked</span>
        </div>
        <div className="admin-stat admin-stat-accent">
          <span className="admin-stat-num">{formatCents(stats?.lifetime_booked_cents ?? 0) || '$0'}</span>
          <span className="admin-stat-label">Lifetime booked</span>
        </div>
      </div>

      <section className="admin-applicant-block">
        <h2>Requests</h2>
        {leads.length === 0 ? (
          <p className="admin-hint">No requests yet.</p>
        ) : (
          <div className="admin-list">
            {leads.map((l) => {
              const value = leadValueCents(l);
              return (
                <Link key={l.id} href={`/admin/catering/${l.id}`} className="admin-list-row admin-list-link catering-row">
                  <div className="admin-list-main">
                    <div className="admin-list-title">
                      <span className={`catering-stage-pill stage-${l.stage}`}>{labelOf(STAGES, l.stage)}</span>
                      {formatEventDate(l.event_date)}
                    </div>
                    <div className="admin-list-meta">
                      {locationLabel(l.location)}
                      {l.guest_count ? ` · ${l.guest_count} guests` : ''} · Received {formatDateTime(l.created_at)}
                    </div>
                  </div>
                  <div className="catering-row-value">
                    {value ? <strong>{formatCents(value.cents)}</strong> : <span>No price yet</span>}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      <section className="admin-applicant-block">
        <h2>Invoices and files</h2>
        <p className="admin-hint">Stored privately. Links expire after a minute and every view is logged.</p>
        <Documents docs={docs} customerId={customer.id} orders={orderOptions} />
      </section>

      <section className="admin-applicant-block">
        <h2>Contact details and notes</h2>
        <CustomerForm customer={customer} />
      </section>

      {profile.role === 'owner' && (
        <section className="admin-applicant-block">
          <h2>Delete customer</h2>
          <p className="admin-hint">
            Permanently removes {customer.full_name} and all of their catering requests. Use it for people who were never real customers or who
            ask to be removed. To just get a request off the board, mark it Spam instead: a customer whose requests are all spam is hidden from
            the customer list.
          </p>
          <DeleteCustomerButton id={customer.id} name={customer.full_name} requests={leads.length} />
        </section>
      )}
    </main>
  );
}

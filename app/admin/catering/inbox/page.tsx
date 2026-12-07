import Link from 'next/link';
import { requireCateringStaff } from '@/lib/admin-auth';
import { AdminBreadcrumb } from '@/components/admin/AdminBreadcrumb';
import { formatDateTime, formatEventDate, labelOf, locationLabel, STAGES } from '@/lib/catering';
import { getGoogleConnection } from '@/lib/google';
import type { EmailProposal, OrderChanges } from '@/lib/catering-email-proposal';
import { CateringNav } from '../CateringNav';
import { EmailCard, EmailRowActions, type InboxEmail, type InboxOrder } from './EmailCard';

export const dynamic = 'force-dynamic';

const VIEWS = [
  { key: 'review', label: 'To review', statuses: ['proposed'] },
  { key: 'skipped', label: 'Not catering', statuses: ['ignored'] },
  { key: 'done', label: 'Done', statuses: ['applied', 'dismissed'] },
  { key: 'problems', label: 'Not read yet', statuses: ['error', 'pending'] },
] as const;
type ViewKey = (typeof VIEWS)[number]['key'];

const EMAIL_COLUMNS =
  'id, status, received_at, from_name, from_email, forwarded_by, subject, snippet, body_text, skip_reason, error, attempts, proposal, matched_customer_id, matched_lead_id, match_method, applied_lead_id';

interface LeadRow extends OrderChanges {
  id: string;
  customer_id: string;
  stage: string;
  created_at: string;
}

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { supabase, profile } = await requireCateringStaff();
  const sp = await searchParams;
  const view: ViewKey = VIEWS.some((v) => v.key === sp.view) ? (sp.view as ViewKey) : 'review';
  const statuses = VIEWS.find((v) => v.key === view)!.statuses;
  const since = new Date(Date.now() - 30 * 86400_000).toISOString();

  let query = supabase
    .from('catering_emails')
    .select(EMAIL_COLUMNS)
    .in('status', [...statuses])
    .order('received_at', { ascending: view === 'review' })
    .limit(60);
  if (view === 'skipped' || view === 'done') query = query.gte('received_at', since);
  const [{ data: rows, error }, counts, google] = await Promise.all([
    query,
    Promise.all(
      VIEWS.map((v) =>
        supabase
          .from('catering_emails')
          .select('id', { count: 'exact', head: true })
          .in('status', [...v.statuses])
          .gte('received_at', v.key === 'skipped' || v.key === 'done' ? since : '2000-01-01')
      )
    ),
    getGoogleConnection(),
  ]);
  const emails = (rows ?? []) as unknown as (InboxEmail & { proposal: EmailProposal | null; matched_customer_id: string | null })[];

  // Customers and their orders, for the "Apply to" choice and the current values.
  const customerIds = [...new Set(emails.map((e) => e.matched_customer_id).filter(Boolean))] as string[];
  const [{ data: customers }, { data: leads }] = await Promise.all([
    customerIds.length
      ? supabase.from('catering_customers').select('id, full_name, company').in('id', customerIds)
      : Promise.resolve({ data: [] }),
    customerIds.length
      ? supabase
          .from('catering_leads')
          .select('id, customer_id, stage, created_at, location, event_date, event_time, guest_count, event_type, utensils_needed')
          .in('customer_id', customerIds)
          .neq('stage', 'spam')
          .order('created_at', { ascending: false })
          .limit(200)
      : Promise.resolve({ data: [] }),
  ]);
  const customerById = new Map((customers ?? []).map((c) => [c.id, c as { id: string; full_name: string; company: string | null }]));
  const ordersFor = (customerId: string | null): InboxOrder[] =>
    ((leads ?? []) as LeadRow[])
      .filter((l) => l.customer_id === customerId)
      .slice(0, 12)
      .map((l) => ({
        id: l.id,
        label: `${l.event_date ? formatEventDate(l.event_date) : 'No date'} · ${l.guest_count ? `${l.guest_count} guests` : 'guests not set'} · ${locationLabel(l.location)} · ${labelOf(STAGES, l.stage)}`,
        current: {
          event_date: l.event_date,
          event_time: l.event_time,
          guest_count: l.guest_count,
          location: l.location,
          event_type: l.event_type,
          utensils_needed: l.utensils_needed,
        },
      }));

  return (
    <main className="admin-wrap catering-wrap">
      <AdminBreadcrumb trail={[{ label: 'Admin', href: '/admin' }, { label: 'Catering', href: '/admin/catering' }, { label: 'Inbox' }]} />
      <div className="admin-page-head">
        <div>
          <h1>Inbox</h1>
          <p className="admin-hint">
            Emails to catering@cravinjc.com that Claude read as catering. Check each suggestion, untick anything that is wrong, then
            Apply. Nothing changes until you do.
          </p>
        </div>
      </div>
      <CateringNav active="inbox" isOwner={profile.role === 'owner'} />

      {error && <p className="admin-error">The Inbox is not set up yet (migration 0015). {error.message}</p>}
      {!error && !google?.gmail_enabled && (
        <p className="admin-hint catering-flash">
          Email intake is off, so no new mail is being read.
          {profile.role === 'owner' ? (
            <>
              {' '}
              Turn it on in <Link href="/admin/catering/settings#email-intake">Settings</Link>.
            </>
          ) : (
            ' An Admin can turn it on in Settings.'
          )}
        </p>
      )}

      <div className="catering-view-toggle" role="tablist" aria-label="View">
        {VIEWS.map((v, i) => (
          <Link
            key={v.key}
            href={v.key === 'review' ? '/admin/catering/inbox' : `/admin/catering/inbox?view=${v.key}`}
            className={view === v.key ? 'is-active' : ''}
            role="tab"
            aria-selected={view === v.key}
          >
            {v.label} <strong>{counts[i].count ?? 0}</strong>
          </Link>
        ))}
      </div>

      {emails.length === 0 && !error && (
        <p className="admin-hint">
          {view === 'review' ? 'Nothing to review.' : view === 'problems' ? 'No problems.' : 'Nothing here in the last 30 days.'}
        </p>
      )}

      {view === 'review' ? (
        emails.map((e) => (
          <EmailCard
            key={e.id}
            email={e}
            proposal={e.proposal}
            customer={e.matched_customer_id ? customerById.get(e.matched_customer_id) ?? null : null}
            orders={ordersFor(e.matched_customer_id)}
          />
        ))
      ) : (
        <ul className="catering-inbox-list">
          {emails.map((e) => (
            <li key={e.id}>
              <div>
                <strong>{e.subject || '(no subject)'}</strong>
                <span className="admin-hint">
                  {' '}
                  {e.from_name || e.from_email} · {formatDateTime(e.received_at)}
                </span>
                <p className="admin-hint">
                  {view === 'problems'
                    ? e.error ?? (e.attempts ? 'Still waiting to be read.' : 'Waiting to be read.')
                    : view === 'done'
                      ? e.status === 'applied'
                        ? 'Applied.'
                        : 'Dismissed.'
                      : e.skip_reason}
                  {e.proposal?.summary && view !== 'problems' ? ` ${e.proposal.summary}` : ''}
                </p>
                {e.status === 'applied' && e.applied_lead_id && (
                  <Link href={`/admin/catering/${e.applied_lead_id}`} className="admin-hint">
                    Open the order
                  </Link>
                )}
              </div>
              <EmailRowActions id={e.id} view={view} />
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

import Link from 'next/link';
import { requireCateringStaff } from '@/lib/admin-auth';
import { AdminBreadcrumb } from '@/components/admin/AdminBreadcrumb';
import { formatDateTime, labelOf } from '@/lib/catering';
import { getGoogleConnection } from '@/lib/google';
import { describeAutoApplied, EMAIL_KINDS, type AutoAppliedInfo, type EmailProposal } from '@/lib/catering-email-proposal';
import { CateringNav } from '../CateringNav';
import { EmailRowActions } from './EmailCard';
import { isOutgoing } from '@/lib/catering-email-parse';

export const dynamic = 'force-dynamic';

const INBOX_VIEWS = [
  { key: 'review', label: 'To review', statuses: ['proposed'] },
  { key: 'skipped', label: 'Not catering', statuses: ['ignored'] },
  { key: 'done', label: 'Done', statuses: ['applied', 'dismissed'] },
  { key: 'problems', label: 'Not read yet', statuses: ['error', 'pending'] },
] as const;
type ViewKey = (typeof INBOX_VIEWS)[number]['key'];

const PAGE = 100;
const BASE_COLUMNS = 'id, gmail_message_id, status, received_at, from_name, from_email, forwarded_by, to_emails, subject, snippet, skip_reason, error, attempts, proposal, matched_customer_id, applied_lead_id';

interface Row {
  id: string;
  gmail_message_id: string;
  status: string;
  received_at: string;
  from_name: string | null;
  from_email: string | null;
  forwarded_by: string | null;
  to_emails: string | null;
  subject: string | null;
  snippet: string | null;
  skip_reason: string | null;
  error: string | null;
  attempts: number;
  proposal: EmailProposal | null;
  matched_customer_id: string | null;
  applied_lead_id: string | null;
  from_sweep?: boolean;
  auto_applied?: AutoAppliedInfo | null;
}

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { supabase, profile } = await requireCateringStaff();
  const sp = await searchParams;
  const view: ViewKey = INBOX_VIEWS.some((v) => v.key === sp.view) ? (sp.view as ViewKey) : 'review';
  const statuses = INBOX_VIEWS.find((v) => v.key === view)!.statuses;
  const since = new Date(Date.now() - 30 * 86400_000).toISOString();
  const recentOnly = view === 'skipped' || view === 'done';

  const list = (columns: string, sweepColumns: boolean) => {
    let q = supabase.from('catering_emails').select(columns, { count: 'exact' }).in('status', [...statuses]);
    if (recentOnly) q = q.gte('processed_at', since);
    // New mail before older mail from the sweep, newest first.
    if (sweepColumns) q = q.order('from_sweep', { ascending: true });
    return q.order('received_at', { ascending: false }).limit(PAGE);
  };
  const [first, counts, google] = await Promise.all([
    list(`${BASE_COLUMNS}, from_sweep, auto_applied`, true),
    Promise.all(
      INBOX_VIEWS.map((v) => {
        const q = supabase.from('catering_emails').select('id', { count: 'exact', head: true }).in('status', [...v.statuses]);
        return v.key === 'skipped' || v.key === 'done' ? q.gte('processed_at', since) : q;
      })
    ),
    getGoogleConnection(),
  ]);
  // Before migration 0016 the sweep columns don't exist yet.
  const res = first.error ? await list(BASE_COLUMNS, false) : first;
  const { error, count } = res;
  const emails = (res.data ?? []) as unknown as Row[];

  const customerIds = [...new Set(emails.map((e) => e.matched_customer_id).filter(Boolean))] as string[];
  const { data: customers } = customerIds.length
    ? await supabase.from('catering_customers').select('id, full_name, company').in('id', customerIds)
    : { data: [] };
  const customerById = new Map((customers ?? []).map((c) => [c.id as string, c as { full_name: string; company: string | null }]));

  const empty = view === 'review' ? 'Nothing to review.' : view === 'problems' ? 'No problems.' : 'Nothing here in the last 30 days.';

  return (
    <main className="admin-wrap catering-wrap">
      <AdminBreadcrumb trail={[{ label: 'Admin', href: '/admin' }, { label: 'Catering', href: '/admin/catering' }, { label: 'Inbox' }]} />
      <div className="admin-page-head">
        <div>
          <h1>Inbox</h1>
          <p className="admin-hint">
            Emails to and from catering@cravinjc.com that Claude read as catering. Open one to check what it found and apply it to an
            order. Clear stage moves (a reply sent, a quote, a booking) happen on their own and are marked here; details wait for you.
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
        {INBOX_VIEWS.map((v, i) => (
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

      {emails.length === 0 && !error && <p className="admin-hint">{empty}</p>}

      {emails.length > 0 && (
        <ul className="catering-inbox-list">
          {emails.map((e) => {
            const customer = e.matched_customer_id ? customerById.get(e.matched_customer_id) : null;
            const auto = describeAutoApplied(e.auto_applied);
            const line =
              view === 'problems'
                ? e.error ?? (e.attempts ? 'Still waiting to be read.' : 'Waiting to be read.')
                : view === 'skipped'
                  ? e.skip_reason
                  : e.proposal?.summary ?? e.snippet;
            return (
              <li key={e.id} className="catering-inbox-row">
                <Link href={`/admin/catering/inbox/${e.id}`} className="catering-inbox-row-link">
                  <span className="catering-inbox-row-top">
                    {e.proposal && view !== 'skipped' && <span className="catering-inbox-kind">{labelOf(EMAIL_KINDS, e.proposal.kind)}</span>}
                    {e.from_sweep && <span className="catering-inbox-kind is-old">Older email</span>}
                    {view === 'done' && (
                      <span className={`catering-inbox-kind ${e.status === 'applied' ? 'is-ok' : ''}`}>
                        {e.status === 'dismissed' ? 'Dismissed' : e.auto_applied ? 'Done automatically' : 'Applied'}
                      </span>
                    )}
                    {e.gmail_message_id.startsWith('quo:') ? (
                      <>
                        <span className="catering-inbox-kind">Call</span>
                        <strong>{isOutgoing(e.from_email, e.forwarded_by) ? `To ${e.to_emails || 'the customer'}` : e.from_name || 'Unknown caller'}</strong>
                      </>
                    ) : isOutgoing(e.from_email, e.forwarded_by) ? (
                      <>
                        <span className="catering-inbox-kind">Sent by us</span>
                        <strong>To {e.to_emails || 'the customer'}</strong>
                      </>
                    ) : (
                      <strong>{e.from_name || e.from_email || 'Unknown sender'}</strong>
                    )}
                    <span className="admin-hint">
                      {customer ? `Customer on file${customer.company ? `, ${customer.company}` : ''}` : view === 'review' ? 'New customer' : ''}
                    </span>
                    <span className="catering-inbox-row-date">{formatDateTime(e.received_at)}</span>
                  </span>
                  <span className="catering-inbox-row-subject">{e.subject || '(no subject)'}</span>
                  {line && <span className="catering-inbox-row-line">{line}</span>}
                  {auto && <span className="catering-inbox-row-line">{auto}</span>}
                </Link>
                {(view === 'skipped' || view === 'problems' || (view === 'done' && e.status === 'dismissed')) && (
                  <EmailRowActions id={e.id} view={view} />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {(count ?? 0) > emails.length && (
        <p className="admin-hint">
          Showing {emails.length} of {count}. Work through these and the rest will show up here.
        </p>
      )}
    </main>
  );
}

import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireCateringStaff } from '@/lib/admin-auth';
import { AdminBreadcrumb } from '@/components/admin/AdminBreadcrumb';
import { formatDateTime, formatEventDate, labelOf, locationLabel, STAGES } from '@/lib/catering';
import { describeAutoApplied, EMAIL_KINDS, type AutoAppliedInfo, type EmailProposal, type OrderChanges } from '@/lib/catering-email-proposal';
import { CateringNav } from '../../CateringNav';
import { EmailCard, EmailRowActions, type InboxEmail, type InboxOrder } from '../EmailCard';
import { isOutgoing } from '@/lib/catering-email-parse';

export const dynamic = 'force-dynamic';

const COLUMNS =
  'id, gmail_message_id, status, received_at, from_name, from_email, forwarded_by, to_emails, subject, snippet, body_text, skip_reason, error, attempts, proposal, matched_customer_id, matched_lead_id, match_method, applied_lead_id';

interface LeadRow extends OrderChanges {
  id: string;
  stage: string;
}

type Email = InboxEmail & {
  gmail_message_id: string;
  to_emails: string | null;
  proposal: EmailProposal | null;
  matched_customer_id: string | null;
  from_sweep?: boolean;
  auto_applied?: AutoAppliedInfo | null;
  call_summary?: string | null;
};

const STATUS_TEXT: Record<string, string> = {
  ignored: 'Skipped: not about catering.',
  applied: 'Applied.',
  dismissed: 'Dismissed.',
  error: 'Could not be read yet.',
  pending: 'Waiting to be read.',
};

export default async function InboxEmailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, profile } = await requireCateringStaff();

  // Columns from migrations 0016 and 0017 are left out on databases that don't have them yet.
  let email: Email | null = null;
  let hasSweep = false;
  for (const extra of [', from_sweep, auto_applied, call_phone, call_summary', ', from_sweep, auto_applied', '']) {
    const res = await supabase.from('catering_emails').select(`${COLUMNS}${extra}`).eq('id', id).maybeSingle();
    if (!res.error) {
      email = res.data as unknown as Email | null;
      hasSweep = extra !== '';
      break;
    }
  }
  if (!email) notFound();
  const isCall = email.gmail_message_id.startsWith('quo:');
  const outgoing = isOutgoing(email.from_email, email.forwarded_by);

  const [{ data: customer }, { data: leads }, queue] = await Promise.all([
    email.matched_customer_id
      ? supabase.from('catering_customers').select('id, full_name, company').eq('id', email.matched_customer_id).maybeSingle()
      : Promise.resolve({ data: null }),
    email.matched_customer_id
      ? supabase
          .from('catering_leads')
          .select('id, stage, location, event_date, event_time, guest_count, event_type, utensils_needed')
          .eq('customer_id', email.matched_customer_id)
          .neq('stage', 'spam')
          .order('created_at', { ascending: false })
          .limit(12)
      : Promise.resolve({ data: [] }),
    // The review queue in the same order as the Inbox list, for Previous / Next.
    supabase
      .from('catering_emails')
      .select('id')
      .eq('status', 'proposed')
      .order(hasSweep ? 'from_sweep' : 'received_at', { ascending: hasSweep })
      .order('received_at', { ascending: false })
      .limit(500),
  ]);

  const orders: InboxOrder[] = ((leads ?? []) as LeadRow[]).map((l) => ({
    id: l.id,
    label: `${l.event_date ? formatEventDate(l.event_date) : 'No date'} · ${l.guest_count ? `${l.guest_count} guests` : 'guests not set'} · ${locationLabel(l.location)} · ${labelOf(STAGES, l.stage)}`,
    stage: l.stage,
    current: {
      event_date: l.event_date,
      event_time: l.event_time,
      guest_count: l.guest_count,
      location: l.location,
      event_type: l.event_type,
      utensils_needed: l.utensils_needed,
    },
  }));

  const ids = ((queue.data ?? []) as { id: string }[]).map((r) => r.id);
  const at = ids.indexOf(email.id);
  const others = ids.filter((x) => x !== email.id);
  // After this one is applied or dismissed, go on to the next one still waiting.
  const nextId = at >= 0 ? ids[at + 1] ?? ids[at - 1] ?? null : others[0] ?? null;
  const prevId = at > 0 ? ids[at - 1] : null;
  const auto = describeAutoApplied(email.auto_applied);
  const reviewing = email.status === 'proposed';

  return (
    <main className="admin-wrap catering-wrap">
      <AdminBreadcrumb
        trail={[
          { label: 'Admin', href: '/admin' },
          { label: 'Catering', href: '/admin/catering' },
          { label: 'Inbox', href: '/admin/catering/inbox' },
          { label: email.subject || '(no subject)' },
        ]}
      />
      <CateringNav active="inbox" isOwner={profile.role === 'owner'} />

      <div className="catering-inbox-pager">
        <Link href="/admin/catering/inbox">← All emails</Link>
        {reviewing && at >= 0 && (
          <span className="admin-hint">
            {at + 1} of {ids.length} to review
          </span>
        )}
        <span className="catering-inbox-pager-steps">
          {prevId && <Link href={`/admin/catering/inbox/${prevId}`}>Previous</Link>}
          {reviewing && at >= 0 && ids[at + 1] && <Link href={`/admin/catering/inbox/${ids[at + 1]}`}>Next</Link>}
        </span>
      </div>

      <div className="catering-inbox-detail">
        <div>
          {reviewing ? (
            <EmailCard
              email={email}
              proposal={email.proposal}
              customer={customer ?? null}
              orders={orders}
              nextHref={nextId ? `/admin/catering/inbox/${nextId}` : null}
              autoNote={auto}
            />
          ) : (
            <section className="admin-applicant-block catering-inbox-card">
              <header>
                {email.proposal && <span className="catering-inbox-kind">{labelOf(EMAIL_KINDS, email.proposal.kind)}</span>}
                <h1 className="catering-inbox-headline">{email.proposal?.summary ?? email.subject ?? '(no subject)'}</h1>
              </header>
              <p>{email.status === 'error' && email.error ? `Could not be read: ${email.error}` : STATUS_TEXT[email.status] ?? email.status}</p>
              {auto && <p className="admin-hint">{auto}</p>}
              {email.skip_reason && email.status === 'ignored' && <p className="admin-hint">Reason: {email.skip_reason}</p>}
              {email.applied_lead_id && (
                <p>
                  <Link href={`/admin/catering/${email.applied_lead_id}`}>Open the order</Link>
                </p>
              )}
              {['ignored', 'error', 'pending', 'dismissed'].includes(email.status) && (
                <EmailRowActions
                  id={email.id}
                  view={email.status === 'ignored' ? 'skipped' : email.status === 'dismissed' ? 'done' : 'problems'}
                />
              )}
              {nextId && (
                <div className="catering-quick-row">
                  <Link href={`/admin/catering/inbox/${nextId}`} className="btn btn-warm">
                    Next email to review
                  </Link>
                </div>
              )}
            </section>
          )}
        </div>

        <aside className="admin-applicant-block catering-inbox-email" aria-label="The email">
          <h2>{email.subject || '(no subject)'}</h2>
          {isCall ? (
            <>
              <dl className="catering-inbox-meta">
                <dt>{outgoing ? 'Called' : 'Caller'}</dt>
                <dd>{outgoing ? email.to_emails : email.from_name}</dd>
                <dt>Ended</dt>
                <dd>{formatDateTime(email.received_at)}</dd>
              </dl>
              {email.call_summary && (
                <>
                  <h3 className="catering-subhead">Quo&apos;s summary</h3>
                  <pre className="catering-inbox-body">{email.call_summary}</pre>
                </>
              )}
              <h3 className="catering-subhead">Transcript</h3>
              <pre className="catering-inbox-body">{email.body_text || '(no transcript)'}</pre>
            </>
          ) : (
            <>
              <dl className="catering-inbox-meta">
                <dt>From</dt>
                <dd>
                  {email.from_name ? `${email.from_name} ` : ''}
                  {email.from_email ? `<${email.from_email}>` : ''}
                </dd>
                {email.forwarded_by && (
                  <>
                    <dt>Forwarded by</dt>
                    <dd>{email.forwarded_by}</dd>
                  </>
                )}
                {isOutgoing(email.from_email, email.forwarded_by) && (
                  <>
                    <dt>To</dt>
                    <dd>{email.to_emails}</dd>
                  </>
                )}
                <dt>{isOutgoing(email.from_email, email.forwarded_by) ? 'Sent' : 'Received'}</dt>
                <dd>
                  {formatDateTime(email.received_at)}
                  {email.from_sweep ? ' (older email, from the sweep)' : ''}
                </dd>
              </dl>
              <pre className="catering-inbox-body">{email.body_text || email.snippet || '(no text)'}</pre>
            </>
          )}
        </aside>
      </div>
    </main>
  );
}

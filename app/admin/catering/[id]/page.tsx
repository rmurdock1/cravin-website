import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireCateringStaff } from '@/lib/admin-auth';
import { AdminBreadcrumb } from '@/components/admin/AdminBreadcrumb';
import { listCateringStaff, loadCateringRules } from '@/lib/catering-server';
import {
  EVENT_TYPES,
  LOST_REASONS,
  PAYMENT_STATUSES,
  SOURCES,
  STAGES,
  formatCents,
  formatDateTime,
  formatEventDate,
  labelOf,
  leadBadges,
  locationLabel,
  CATERING_DOC_COLUMNS,
  type CateringDocument,
  type Stage,
} from '@/lib/catering';
import type { CartLine } from '@/lib/catering-pricing';
import { VARIANT_LABELS, firstName } from '@/lib/catering-emails';
import { BadgeList } from '../BadgeList';
import type { Badge } from '@/lib/catering';
import { DealForm, DetailsForm, StageButtons } from '../LeadControls';
import { VerifyButton } from '../Selection';
import { Documents } from '../Documents';
import { ActivityFeed, Composer, OrderActions, type FeedItem, type FeedKind } from '../OrderControls';

export const dynamic = 'force-dynamic';

interface LeadDetail {
  id: string;
  customer_id: string;
  location: string | null;
  source: string;
  event_date: string | null;
  event_time: string | null;
  guest_count: number | null;
  event_type: string | null;
  utensils_needed: boolean | null;
  message: string | null;
  cart: CartLine[] | null;
  cart_total_cents: number | null;
  browser_total_cents: number | null;
  price_mismatch: boolean;
  quoted_cents: number | null;
  final_cents: number | null;
  payment_status: string;
  stage: Stage;
  lost_reason: string | null;
  assigned_to: string | null;
  first_response_at: string | null;
  not_verified: boolean;
  auto_reply_variant: string | null;
  auto_reply_sent_at: string | null;
  attribution: Record<string, string> | null;
  created_at: string;
  // Migration 0014; undefined until it is applied.
  calendar_event_id?: string | null;
  calendar_event_url?: string | null;
  calendar_synced_at?: string | null;
  calendar_error?: string | null;
  customer: {
    id: string;
    full_name: string;
    email: string | null;
    phone: string | null;
    company: string | null;
    marketing_opt_in: boolean;
    created_at: string;
  } | null;
}

interface SiblingOrder {
  id: string;
  stage: Stage;
  event_date: string | null;
  guest_count: number | null;
  created_at: string;
}

interface TimelineEvent {
  id: string;
  type: string;
  from_stage: Stage | null;
  to_stage: Stage | null;
  body: string | null;
  metadata: Record<string, unknown> | null;
  actor_id: string | null;
  created_at: string;
}

// hooks/useCateringCart is a client module, so its sizeLabel can't be called here.
const sizeLabel = (size: string) => (size === 'half' ? 'Half Pan' : size === 'full' ? 'Full Pan' : '');

function Detail({ label, value, empty = 'Not given' }: { label: string; value: React.ReactNode; empty?: string }) {
  return (
    <div className="order-field">
      <span className="order-field-label">{label}</span>
      <span className="order-field-value">{value || value === 0 ? value : <span className="order-dim">{empty}</span>}</span>
    </div>
  );
}

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="order-line">
      <span>{label}</span>
      <span>{children}</span>
    </div>
  );
}

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' });

const FEED_KIND: Record<string, FeedKind> = {
  note: 'note',
  call_logged: 'call',
  email_sent: 'email',
  alert_sent: 'email',
};

/** The one thing to do next on this order, in plain words. Rule-based for now;
 *  the email and phone review will add to this later. */
function nextStep(
  lead: { stage: Stage; not_verified: boolean; event_date: string | null; payment_status: string; quoted_cents: number | null },
  badges: Badge[],
  name: string,
  today: string,
): { title: string; text: string } | null {
  if (lead.not_verified) {
    return {
      title: 'Check this old order',
      text: 'It came in before the new system, so its stage and amounts have not been checked. Compare it with the invoice or the email thread, fix the stage and amounts, then mark it verified.',
    };
  }
  const overdue = badges.some((b) => b.kind === 'needs-reply');
  switch (lead.stage) {
    case 'new':
      return {
        title: overdue ? `Reply to ${name} now` : `Reach out to ${name}`,
        text: `${overdue ? 'This request has waited longer than your reply time. ' : ''}Call, text or email them, then press Mark contacted. Logging a call also marks it contacted.`,
      };
    case 'contacted':
      return { title: 'Send a quote', text: 'Once you have sent a price, move this to Quoted and enter the amount.' };
    case 'quoted':
      return {
        title: `Follow up with ${name}`,
        text: 'Check whether they want to go ahead. When they agree, move this to Confirmed. If they say no, move it to Lost with the reason.',
      };
    case 'confirmed':
      if (lead.event_date && lead.event_date < today) {
        return { title: 'Close this order', text: 'The event has passed. Move it to Completed with the amount charged.' };
      }
      return lead.payment_status === 'paid'
        ? { title: 'Ready for the event', text: 'Confirmed and paid. Nothing to do until the event.' }
        : { title: 'Collect payment', text: 'Confirmed but not marked paid. Update the payment once the deposit or full amount comes in.' };
    default:
      return null;
  }
}

const FIELD_LABELS: Record<string, string> = {
  quoted_cents: 'Quote',
  final_cents: 'Final amount',
  payment_status: 'Payment',
  assigned_to: 'Assigned to',
  location: 'Location',
  event_date: 'Event date',
  event_time: 'Time',
  guest_count: 'Guests',
  event_type: 'Event type',
  utensils_needed: 'Utensils',
};

function describeEvent(e: TimelineEvent, names: Map<string, string>): string {
  const stage = (s: Stage | null) => labelOf(STAGES, s);
  switch (e.type) {
    case 'created':
      return e.body ?? 'Lead created';
    case 'stage_change':
      return `${stage(e.from_stage)} → ${stage(e.to_stage)}${e.body ? ` (${e.body})` : ''}`;
    case 'call_logged':
      return `Call logged${e.body ? `: ${e.body}` : ''}`;
    case 'note':
      return e.body ?? '';
    case 'field_change': {
      const changes = (e.metadata ?? {}) as Record<string, { from: unknown; to: unknown }>;
      const show = (k: string, v: unknown) => {
        if (v === null || v === undefined || v === '') return 'blank';
        if (k.endsWith('_cents')) return formatCents(Number(v));
        if (k === 'assigned_to') return names.get(String(v)) ?? 'someone';
        if (k === 'location') return locationLabel(String(v));
        if (k === 'payment_status') return labelOf(PAYMENT_STATUSES, String(v));
        if (k === 'event_type') return labelOf(EVENT_TYPES, String(v));
        if (k === 'utensils_needed') return v ? 'yes' : 'no';
        return String(v);
      };
      if ('not_verified' in changes && changes.not_verified.to === false) return 'Marked as verified';
      return Object.entries(changes)
        .map(([k, c]) => `${FIELD_LABELS[k] ?? k}: ${show(k, c.from)} → ${show(k, c.to)}`)
        .join('; ');
    }
    case 'email_sent':
      return e.body ?? 'Email sent';
    case 'alert_sent':
      return e.body ?? 'Staff alert sent';
    default:
      return e.body ?? e.type;
  }
}

const TYPE_LABELS: Record<string, string> = {
  created: 'Created',
  stage_change: 'Stage',
  call_logged: 'Call',
  note: 'Note',
  field_change: 'Edit',
  email_sent: 'Email',
  alert_sent: 'Alert',
};

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireCateringStaff();

  const [{ data }, { data: eventRows }, rules, staff, { data: docRows }, { data: emailRows }] = await Promise.all([
    supabase
      .from('catering_leads')
      .select('*, customer:catering_customers(id, full_name, email, phone, company, marketing_opt_in, created_at)')
      .eq('id', id)
      .single(),
    supabase.from('catering_lead_events').select('*').eq('lead_id', id).order('created_at', { ascending: false }),
    loadCateringRules(supabase),
    listCateringStaff(),
    supabase.from('catering_documents').select(CATERING_DOC_COLUMNS).eq('lead_id', id).order('created_at', { ascending: false }),
    // Emails applied to this order from Catering > Inbox (none before migration 0015).
    supabase
      .from('catering_emails')
      .select('id, received_at, from_name, from_email, subject, body_text, proposal')
      .eq('applied_lead_id', id)
      .order('received_at', { ascending: false })
      .limit(20),
  ]);
  const orderEmails = (emailRows ?? []) as {
    id: string;
    received_at: string;
    from_name: string | null;
    from_email: string | null;
    subject: string | null;
    body_text: string | null;
    proposal: { summary?: string } | null;
  }[];
  const docs = (docRows ?? []) as CateringDocument[];
  if (!data) notFound();
  const lead = data as unknown as LeadDetail;
  const c = lead.customer;

  // Every order from this customer, for the switcher and the customer card.
  const [{ data: siblingRows }, { data: stats }] = c
    ? await Promise.all([
        supabase
          .from('catering_leads')
          .select('id, stage, event_date, guest_count, created_at')
          .eq('customer_id', c.id)
          .neq('stage', 'spam')
          .order('created_at', { ascending: false }),
        supabase.from('catering_customer_stats').select('*').eq('customer_id', c.id).maybeSingle(),
      ])
    : [{ data: [] }, { data: null }];
  const siblings = (siblingRows ?? []) as SiblingOrder[];
  const orders = siblings.some((o) => o.id === lead.id) ? siblings : [lead as SiblingOrder, ...siblings];
  const isLatest = orders[0]?.id === lead.id;
  const previous = orders.find((o) => o.id !== lead.id);

  const events = (eventRows ?? []) as TimelineEvent[];
  const names = new Map(staff.map((s) => [s.id, s.name]));
  const now = new Date();
  const badges = leadBadges(lead, now, rules.settings, rules.closures);
  const name = c?.full_name ?? 'Unknown customer';
  const first = c ? firstName(c.full_name) : 'the customer';
  const step = nextStep(lead, badges, first, new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }));
  const autoReplyFailed =
    Boolean(lead.auto_reply_variant) &&
    !lead.auto_reply_sent_at &&
    events.some((e) => e.type === 'email_sent' && (e.metadata as { kind?: string; status?: string } | null)?.kind === 'auto_reply' && (e.metadata as { status?: string }).status === 'failed');
  const variantLabel = lead.auto_reply_variant ? (VARIANT_LABELS as Record<string, string>)[lead.auto_reply_variant] ?? lead.auto_reply_variant : null;
  const lostReason = lead.lost_reason
    ? lead.lost_reason.replace(/^([a-z_]+)/, (m) => labelOf(LOST_REASONS, m))
    : null;
  const extraFlags = [
    ...(lead.not_verified ? [{ key: 'old', label: 'Old order, not verified' }] : []),
    ...(lead.stage === 'lost' && lostReason ? [{ key: 'lost', label: `Lost: ${lostReason}` }] : []),
  ];
  const orderTitle = isLatest ? 'Recent order' : `${labelOf(STAGES, lead.stage)} order`;
  const feed: FeedItem[] = events.map((e) => ({
    id: e.id,
    kind: FEED_KIND[e.type] ?? 'change',
    type: TYPE_LABELS[e.type] ?? e.type,
    when: formatDateTime(e.created_at),
    who: e.actor_id ? names.get(e.actor_id) ?? 'Staff' : 'System',
    text: describeEvent(e, names),
    failed: (e.metadata as { status?: string } | null)?.status === 'failed',
  }));
  // Imported customers were created on import day; their first order is older.
  const firstOrder = orders[orders.length - 1]?.created_at;
  const customerSince = c && firstOrder && firstOrder < c.created_at ? firstOrder : (c?.created_at ?? lead.created_at);
  const money = (cents: number | null) => (cents === null ? null : formatCents(cents) || '$0');

  return (
    <main className="admin-wrap catering-wrap order-page">
      <AdminBreadcrumb
        trail={[
          { label: 'Admin', href: '/admin' },
          { label: 'Catering', href: '/admin/catering' },
          ...(c ? [{ label: 'Customers', href: '/admin/catering/customers' }] : []),
          { label: name },
        ]}
      />

      <header className="order-head">
        <div className="order-head-row">
          <div className="order-who">
            <h1>
              {name}
              <span className={`catering-stage-pill stage-${lead.stage}`}>{labelOf(STAGES, lead.stage)}</span>
            </h1>
            <p className="order-contact">
              {c?.company && <span>{c.company}</span>}
              {c?.email ? <a href={`mailto:${c.email}`}>{c.email}</a> : <span className="order-dim">No email on file</span>}
              {c?.phone ? <a href={`tel:${c.phone.replace(/[^\d+]/g, '')}`}>{c.phone}</a> : <span className="order-dim">No phone on file</span>}
            </p>
          </div>
          <OrderActions id={lead.id} stage={lead.stage} email={c?.email ?? null} phone={c?.phone ?? null} />
        </div>
        <div className="order-status">
          <StageButtons
            id={lead.id}
            stage={lead.stage}
            quotedCents={lead.quoted_cents}
            finalCents={lead.final_cents}
            estimateCents={lead.quoted_cents ?? lead.cart_total_cents}
          />
          {(badges.length > 0 || extraFlags.length > 0) && <BadgeList badges={badges} extra={extraFlags} />}
        </div>
      </header>

      {autoReplyFailed && (
        <p className="admin-error catering-email-warning" role="alert">
          The automatic reply to this customer could not be sent. The system tries again for up to a day; reply to them yourself
          if it is urgent.
        </p>
      )}

      {orders.length > 1 && (
        <div className="order-switcher" role="navigation" aria-label="Orders from this customer">
          <span>Orders from {first}:</span>
          {orders.map((o) => (
            <Link
              key={o.id}
              href={`/admin/catering/${o.id}`}
              aria-current={o.id === lead.id ? 'page' : undefined}
              className={o.id === lead.id ? 'is-active' : undefined}
            >
              {o.event_date ? formatEventDate(o.event_date) : `Received ${shortDate(o.created_at)}`}
              {o.guest_count ? ` · ${o.guest_count} guests` : ''} · {labelOf(STAGES, o.stage)}
            </Link>
          ))}
        </div>
      )}

      <div className="order-grid">
        <div className="order-main">
          {step && (
            <section className="order-card order-next">
              <h2>{step.title}</h2>
              <p>{step.text}</p>
              {lead.not_verified && (
                <div className="order-next-actions">
                  <VerifyButton id={lead.id} />
                </div>
              )}
            </section>
          )}

          <section className="order-card">
            <div className="order-card-head">
              <h2>{orderTitle}</h2>
            </div>
            <div className="order-fields">
              <Detail label="Event date" value={lead.event_date ? formatEventDate(lead.event_date) : null} />
              <Detail label="Store" value={lead.location ? locationLabel(lead.location) : null} empty="Not chosen" />
              <Detail label="Guests" value={lead.guest_count} />
              <Detail label="Time" value={lead.event_time} />
              <Detail label="Event type" value={lead.event_type ? labelOf(EVENT_TYPES, lead.event_type) : null} />
              <Detail
                label="Plates and utensils"
                value={lead.utensils_needed === null ? null : lead.utensils_needed ? 'Yes, include' : 'No'}
              />
            </div>
            <details className="catering-edit">
              <summary>Edit event details</summary>
              <DetailsForm id={lead.id} lead={lead} />
            </details>

            <div className="order-money">
              <div>
                <span>Cart total</span>
                <strong className={lead.cart_total_cents ? undefined : 'order-dim'}>{lead.cart_total_cents ? money(lead.cart_total_cents) : 'None'}</strong>
              </div>
              <div>
                <span>Quote</span>
                <strong className={lead.quoted_cents === null ? 'order-dim' : undefined}>{money(lead.quoted_cents) ?? 'None'}</strong>
              </div>
              <div>
                <span>{lead.stage === 'completed' ? 'Charged' : 'Final'}</span>
                <strong className={lead.final_cents === null ? 'order-dim' : undefined}>{money(lead.final_cents) ?? 'None'}</strong>
              </div>
              <div>
                <span>Payment</span>
                <strong>{labelOf(PAYMENT_STATUSES, lead.payment_status)}</strong>
              </div>
            </div>
            <details className="catering-edit">
              <summary>Edit amounts, payment or who it is assigned to</summary>
              <DealForm
                id={lead.id}
                quotedCents={lead.quoted_cents}
                finalCents={lead.final_cents}
                paymentStatus={lead.payment_status}
                assignedTo={lead.assigned_to}
                staff={staff}
              />
            </details>

            {lead.cart && lead.cart.length > 0 && (
              <>
                <h3 className="order-subhead">
                  Items <span>Website cart</span>
                </h3>
                {lead.price_mismatch && (
                  <p className="admin-error catering-gap">
                    Price check: the customer&apos;s screen showed{' '}
                    {lead.browser_total_cents !== null ? formatCents(lead.browser_total_cents) : 'a different total'}, but
                    our prices come to {formatCents(lead.cart_total_cents ?? 0)}. The total below uses our prices.
                  </p>
                )}
                <div className="catering-table-wrap">
                  <table className="catering-items">
                    <thead>
                      <tr>
                        <th scope="col">Item</th>
                        <th scope="col">Qty</th>
                        <th scope="col">Each</th>
                        <th scope="col">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lead.cart.map((l, i) => (
                        <tr key={`${l.id}-${l.size}-${i}`}>
                          <td>
                            {l.name}
                            {sizeLabel(l.size) && <span className="catering-size"> {sizeLabel(l.size)}</span>}
                          </td>
                          <td>{l.qty}</td>
                          <td>{formatCents(l.price_cents)}</td>
                          <td>{formatCents(l.price_cents * l.qty)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <th scope="row" colSpan={3}>
                          Cart total
                        </th>
                        <td>{formatCents(lead.cart_total_cents ?? 0)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </>
            )}

            {lead.message ? (
              <div className="order-message">
                <h3 className="order-subhead">
                  {lead.cart?.length ? "Customer's note" : "What they asked for"}
                  {!lead.cart?.length && <span>No website cart</span>}
                </h3>
                <p>{lead.message}</p>
              </div>
            ) : (
              !lead.cart?.length && <p className="order-dim order-gap">No items or message on this order yet.</p>
            )}
          </section>

          <section className="order-card" id="activity">
            <h2>Activity</h2>
            <Composer id={lead.id} />
            <ActivityFeed items={feed} />
          </section>
        </div>

        <aside className="order-side">
          {c && (
            <section className="order-card">
              <h2>Customer</h2>
              <Line label="Orders">{stats?.lead_count ?? orders.length}</Line>
              <Line label="Booked, lifetime">{formatCents(stats?.lifetime_booked_cents ?? 0) || '$0'}</Line>
              <Line label="Previous order">{previous ? shortDate(previous.created_at) : 'None'}</Line>
              <Line label="Customer since">{shortDate(customerSince)}</Line>
              <Line label="Specials emails">{c.marketing_opt_in ? 'Yes' : 'No'}</Line>
              <Link href={`/admin/catering/customers/${c.id}`} className="order-side-link">
                Open customer profile
              </Link>
            </section>
          )}
          {c && (
            <section className="order-card" id="invoices">
              <h2>Invoices</h2>
              <Documents docs={docs} customerId={c.id} leadId={lead.id} compact />
            </section>
          )}
          {orderEmails.length > 0 && (
            <section className="order-card" id="emails">
              <h2>Emails</h2>
              {orderEmails.map((m) => (
                <details key={m.id} className="order-email">
                  <summary>
                    <strong>{m.subject || '(no subject)'}</strong>
                    <span className="order-dim">
                      {' '}
                      {m.from_name || m.from_email} · {formatDateTime(m.received_at)}
                    </span>
                  </summary>
                  {m.proposal?.summary && <p>{m.proposal.summary}</p>}
                  <pre className="catering-inbox-body">{m.body_text || '(no text)'}</pre>
                </details>
              ))}
            </section>
          )}
          <section className="order-card">
            <h2>About this order</h2>
            <Line label="Assigned to">{lead.assigned_to ? names.get(lead.assigned_to) ?? 'Staff' : <span className="order-dim">Nobody yet</span>}</Line>
            <Line label="Came in by">{labelOf(SOURCES, lead.source)}</Line>
            <Line label="Received">{formatDateTime(lead.created_at)}</Line>
            <Line label="First reply">{lead.first_response_at ? formatDateTime(lead.first_response_at) : <span className="order-dim">None yet</span>}</Line>
            {(lead.calendar_event_id || lead.calendar_error) && (
              <Line label="Calendar">
                {lead.calendar_error ? (
                  <span className="admin-error">Not updated: {lead.calendar_error}</span>
                ) : lead.calendar_event_url ? (
                  <a href={lead.calendar_event_url} target="_blank" rel="noopener noreferrer">
                    On the catering calendar
                  </a>
                ) : (
                  'On the catering calendar'
                )}
              </Line>
            )}
            {lead.auto_reply_sent_at && variantLabel && (
              <Line label="Automatic reply">
                {variantLabel}, {formatDateTime(lead.auto_reply_sent_at)}
              </Line>
            )}
            {lead.attribution && Object.keys(lead.attribution).length > 0 && (
              <Line label="Came from">
                {Object.entries(lead.attribution)
                  .map(([k, v]) => `${k.replace(/^utm_/, '')}: ${v}`)
                  .join(' · ')}
              </Line>
            )}
          </section>
        </aside>
      </div>
    </main>
  );
}

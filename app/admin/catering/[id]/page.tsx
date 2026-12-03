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
  leadValueCents,
  locationLabel,
  type Stage,
} from '@/lib/catering';
import type { CartLine } from '@/lib/catering-pricing';
import { VARIANT_LABELS } from '@/lib/catering-emails';
import { BadgeList } from '../BadgeList';
import { DealForm, DetailsForm, NoteForm, QuickActions, StageButtons } from '../LeadControls';
import { NotVerifiedBanner } from '../BulkBar';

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
  customer: {
    id: string;
    full_name: string;
    email: string | null;
    phone: string | null;
    company: string | null;
  } | null;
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

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="admin-detail">
      <span className="admin-detail-label">{label}</span>
      <span className="admin-detail-value">{value || '—'}</span>
    </div>
  );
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

  const [{ data }, { data: eventRows }, rules, staff] = await Promise.all([
    supabase
      .from('catering_leads')
      .select('*, customer:catering_customers(id, full_name, email, phone, company)')
      .eq('id', id)
      .single(),
    supabase.from('catering_lead_events').select('*').eq('lead_id', id).order('created_at', { ascending: false }),
    loadCateringRules(supabase),
    listCateringStaff(),
  ]);
  if (!data) notFound();
  const lead = data as unknown as LeadDetail;
  const events = (eventRows ?? []) as TimelineEvent[];
  const names = new Map(staff.map((s) => [s.id, s.name]));
  const badges = leadBadges(lead, new Date(), rules.settings, rules.closures);
  const value = leadValueCents(lead);
  const c = lead.customer;
  const phoneHref = c?.phone?.replace(/[^\d+]/g, '');
  const name = c?.full_name ?? 'Unknown customer';
  const autoReplyFailed =
    Boolean(lead.auto_reply_variant) &&
    !lead.auto_reply_sent_at &&
    events.some((e) => e.type === 'email_sent' && (e.metadata as { kind?: string; status?: string } | null)?.kind === 'auto_reply' && (e.metadata as { status?: string }).status === 'failed');
  const variantLabel = lead.auto_reply_variant ? (VARIANT_LABELS as Record<string, string>)[lead.auto_reply_variant] ?? lead.auto_reply_variant : null;
  const lostReason = lead.lost_reason
    ? lead.lost_reason.replace(/^([a-z_]+)/, (m) => labelOf(LOST_REASONS, m))
    : null;

  return (
    <main className="admin-wrap catering-wrap">
      <AdminBreadcrumb
        trail={[
          { label: 'Admin', href: '/admin' },
          { label: 'Catering', href: '/admin/catering' },
          { label: name },
        ]}
      />
      <Link href="/admin/catering" className="admin-back-link">
        ← Back to leads
      </Link>

      <div className="admin-page-head">
        <div>
          <h1>{name}</h1>
          <p className="admin-hint">
            <span className={`catering-stage-pill stage-${lead.stage}`}>{labelOf(STAGES, lead.stage)}</span>{' '}
            {labelOf(SOURCES, lead.source)} · Received {formatDateTime(lead.created_at)}
            {value ? ` · ${formatCents(value.cents)} ${value.basis === 'cart' ? 'cart' : value.basis === 'quote' ? 'quoted' : 'final'}` : ''}
          </p>
          {badges.length > 0 && <BadgeList badges={badges} />}
          {lead.stage === 'lost' && lostReason && <p className="admin-hint">Lost: {lostReason}</p>}
        </div>
      </div>

      {autoReplyFailed && (
        <p className="admin-error catering-email-warning" role="alert">
          The automatic reply to this customer could not be sent. The system tries again for up to a day; reply to them yourself
          if it is urgent.
        </p>
      )}

      {lead.not_verified && <NotVerifiedBanner id={lead.id} />}

      <QuickActions id={lead.id} stage={lead.stage} />

      <section className="admin-applicant-block">
        <h2>Customer</h2>
        {c ? (
          <>
            <div className="catering-contact">
              {c.phone && (
                <a className="btn btn-outline" href={`tel:${phoneHref}`}>
                  Call
                </a>
              )}
              {c.phone && (
                <a className="btn btn-outline" href={`sms:${phoneHref}`}>
                  Text
                </a>
              )}
              {c.email && (
                <a className="btn btn-outline" href={`mailto:${c.email}`}>
                  Email
                </a>
              )}
            </div>
            <div className="catering-detail-grid">
              <Detail label="Name" value={<Link href={`/admin/catering/customers/${c.id}`}>{c.full_name}</Link>} />
              <Detail label="Company" value={c.company} />
              <Detail label="Email" value={c.email && <a href={`mailto:${c.email}`}>{c.email}</a>} />
              <Detail label="Phone" value={c.phone && <a href={`tel:${phoneHref}`}>{c.phone}</a>} />
            </div>
          </>
        ) : (
          <p className="admin-hint">Customer record not found.</p>
        )}
      </section>

      <section className="admin-applicant-block">
        <h2>Stage</h2>
        <StageButtons
          id={lead.id}
          stage={lead.stage}
          quotedCents={lead.quoted_cents}
          finalCents={lead.final_cents}
          estimateCents={lead.quoted_cents ?? lead.cart_total_cents}
        />
        {lead.auto_reply_sent_at && variantLabel && (
          <p className="admin-hint catering-gap">
            Automatic reply ({variantLabel}) sent {formatDateTime(lead.auto_reply_sent_at)}.
          </p>
        )}
        {lead.first_response_at && (
          <p className="admin-hint catering-gap">First reply recorded {formatDateTime(lead.first_response_at)}.</p>
        )}
      </section>

      <section className="admin-applicant-block">
        <h2>Event</h2>
        <div className="catering-detail-grid">
          <Detail label="Location" value={locationLabel(lead.location)} />
          <Detail label="Event date" value={lead.event_date ? formatEventDate(lead.event_date) : null} />
          <Detail label="Time" value={lead.event_time} />
          <Detail label="Guests" value={lead.guest_count} />
          <Detail label="Event type" value={labelOf(EVENT_TYPES, lead.event_type)} />
          <Detail
            label="Plates and utensils"
            value={lead.utensils_needed === null ? null : lead.utensils_needed ? 'Yes, include' : 'No'}
          />
        </div>
        {lead.message && (
          <>
            <h3 className="catering-subhead">Customer&apos;s message</h3>
            <p className="admin-applicant-experience">{lead.message}</p>
          </>
        )}
        <details className="catering-edit">
          <summary>Edit event details</summary>
          <DetailsForm id={lead.id} lead={lead} />
        </details>
      </section>

      {lead.cart && lead.cart.length > 0 && (
        <section className="admin-applicant-block">
          <h2>Cart</h2>
          {lead.price_mismatch && (
            <p className="admin-error catering-gap">
              Price check: the customer&apos;s screen showed{' '}
              {lead.browser_total_cents !== null ? formatCents(lead.browser_total_cents) : 'a different total'}, but
              our prices come to {formatCents(lead.cart_total_cents ?? 0)}. The total below uses our prices.
            </p>
          )}
          <div className="catering-table-wrap">
            <table className="catering-table">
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
        </section>
      )}

      <section className="admin-applicant-block">
        <h2>Quote and payment</h2>
        <DealForm
          id={lead.id}
          quotedCents={lead.quoted_cents}
          finalCents={lead.final_cents}
          paymentStatus={lead.payment_status}
          assignedTo={lead.assigned_to}
          staff={staff}
        />
      </section>

      <section className="admin-applicant-block">
        <h2>Notes and timeline</h2>
        <NoteForm id={lead.id} />
        <ol className="catering-timeline">
          {events.map((e) => (
            <li key={e.id} className={`tl-${e.type}${(e.metadata as { status?: string } | null)?.status === 'failed' ? ' tl-failed' : ''}`}>
              <div className="catering-tl-head">
                <span className="catering-tl-type">{TYPE_LABELS[e.type] ?? e.type}</span>
                <span>
                  {formatDateTime(e.created_at)} · {e.actor_id ? names.get(e.actor_id) ?? 'Staff' : 'System'}
                </span>
              </div>
              <p>{describeEvent(e, names)}</p>
            </li>
          ))}
        </ol>
        {lead.attribution && Object.keys(lead.attribution).length > 0 && (
          <p className="admin-hint catering-gap">
            Came from:{' '}
            {Object.entries(lead.attribution)
              .map(([k, v]) => `${k.replace(/^utm_/, '')}: ${v}`)
              .join(' · ')}
          </p>
        )}
      </section>
    </main>
  );
}

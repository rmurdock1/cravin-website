'use client';

import Link from 'next/link';
import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { deleteCateringDocument, getCateringDocumentUrl, recordCateringDocument, type ActionState } from './actions';
import {
  CATERING_DOC_BUCKET,
  CATERING_DOC_MAX_BYTES,
  CATERING_DOC_MIME,
  DOC_KINDS,
  formatCents,
  labelOf,
  type CateringDocument,
} from '@/lib/catering';
import { Status } from './LeadControls';

const shortDay = (ymd: string) =>
  new Date(`${ymd}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

/** Invoices and other files for a customer, or for one of their orders. */
export function Documents({
  docs,
  customerId,
  leadId = null,
  orders,
  compact = false,
}: {
  docs: CateringDocument[];
  customerId: string;
  /** On the order page: new files attach to this order. */
  leadId?: string | null;
  /** On the customer page: label each file with its order, and let staff pick the order for a new file. */
  orders?: { id: string; label: string }[];
  compact?: boolean;
}) {
  const [msg, setMsg] = useState<ActionState>(null);
  const orderLabel = new Map(orders?.map((o) => [o.id, o.label]));
  return (
    <div className={`catering-docs${compact ? ' is-compact' : ''}`}>
      {docs.length === 0 ? (
        <p className="order-dim">No invoices or files yet.</p>
      ) : (
        <ul className="catering-doc-list">
          {docs.map((d) => (
            <DocRow key={d.id} doc={d} order={orders && d.lead_id ? { id: d.lead_id, label: orderLabel.get(d.lead_id) } : null} onMsg={setMsg} />
          ))}
        </ul>
      )}
      <Status state={msg} />
      <AddDocument customerId={customerId} leadId={leadId} orders={orders} />
    </div>
  );
}

function DocRow({
  doc,
  order,
  onMsg,
}: {
  doc: CateringDocument;
  order: { id: string; label?: string } | null;
  onMsg: (s: ActionState) => void;
}) {
  const [pending, startTransition] = useTransition();
  const [opening, setOpening] = useState(false);
  const router = useRouter();
  const meta = [
    doc.kind !== 'invoice' ? labelOf(DOC_KINDS, doc.kind) : null,
    doc.invoice_number ? `No. ${doc.invoice_number}` : null,
    doc.amount_cents != null ? formatCents(doc.amount_cents) : null,
    doc.paid_on ? `Paid ${shortDay(doc.paid_on)}${doc.payment_method ? `, ${doc.payment_method}` : ''}` : doc.payment_method,
  ].filter(Boolean);

  async function open() {
    setOpening(true);
    // Open the tab first so the browser doesn't block it as a pop-up.
    const tab = window.open('', '_blank');
    const res = await getCateringDocumentUrl(doc.id);
    setOpening(false);
    if (res.ok) {
      if (tab) tab.location.href = res.url;
      else window.open(res.url, '_blank', 'noopener,noreferrer');
    } else {
      tab?.close();
      onMsg({ ok: false, message: res.message });
    }
  }

  return (
    <li className="catering-doc">
      <span className="catering-doc-icon" aria-hidden="true">
        {doc.file_name.toLowerCase().endsWith('.pdf') ? 'PDF' : 'IMG'}
      </span>
      <div className="catering-doc-main">
        <button type="button" className="catering-doc-title" onClick={open} disabled={opening}>
          {doc.title}
        </button>
        {meta.length > 0 && <span className="catering-doc-meta">{meta.join(' · ')}</span>}
        {doc.note && <span className="catering-doc-meta">{doc.note}</span>}
        {order && (
          <Link href={`/admin/catering/${order.id}`} className="catering-doc-order">
            {order.label ?? 'Open order'}
          </Link>
        )}
      </div>
      <div className="catering-doc-actions">
        <button type="button" className="btn btn-outline btn-sm" onClick={open} disabled={opening}>
          {opening ? 'Opening…' : 'Open'}
        </button>
        <button
          type="button"
          className="catering-doc-delete"
          disabled={pending}
          aria-label={`Delete ${doc.title}`}
          onClick={() => {
            if (!window.confirm(`Delete "${doc.title}"? The file is removed for good.`)) return;
            startTransition(async () => {
              const res = await deleteCateringDocument(doc.id);
              onMsg(res);
              if (res?.ok) router.refresh();
            });
          }}
        >
          {pending ? 'Deleting…' : 'Delete'}
        </button>
      </div>
    </li>
  );
}

function AddDocument({
  customerId,
  leadId,
  orders,
}: {
  customerId: string;
  leadId: string | null;
  orders?: { id: string; label: string }[];
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<ActionState>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const router = useRouter();

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const file = fd.get('file');
    if (!(file instanceof File) || !file.size) return setMsg({ ok: false, message: 'Choose a file first.' });
    if (!CATERING_DOC_MIME.includes(file.type)) return setMsg({ ok: false, message: 'Use a PDF or a photo (JPG, PNG, WebP, HEIC).' });
    if (file.size > CATERING_DOC_MAX_BYTES) return setMsg({ ok: false, message: 'That file is over 10 MB.' });

    setBusy(true);
    setMsg(null);
    try {
      // Straight to the private bucket with this staff member's session, so storage rules apply.
      const supabase = createClient();
      const safe = file.name.replace(/[^\w.\-]+/g, '_').slice(-120);
      const path = `${customerId}/${crypto.randomUUID()}-${safe}`;
      const { error } = await supabase.storage.from(CATERING_DOC_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
      if (error) return setMsg({ ok: false, message: error.message });

      const get = (k: string) => String(fd.get(k) ?? '');
      const res = await recordCateringDocument({
        customer_id: customerId,
        lead_id: leadId ?? (get('lead_id') || null),
        storage_path: path,
        file_name: file.name,
        mime_type: file.type || null,
        size_bytes: file.size,
        kind: get('kind'),
        title: get('title'),
        invoice_number: get('invoice_number'),
        amount: get('amount'),
        paid_on: get('paid_on'),
        payment_method: get('payment_method'),
      });
      setMsg(res);
      if (res?.ok) {
        formRef.current?.reset();
        if (detailsRef.current) detailsRef.current.open = false;
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <details className="catering-edit catering-doc-add" ref={detailsRef}>
        <summary>Add an invoice or file</summary>
        <form ref={formRef} onSubmit={onSubmit} className="catering-doc-form">
          <label className="is-wide">
            <span>File (PDF or photo, up to 10 MB)</span>
            <input type="file" name="file" accept={CATERING_DOC_MIME.join(',')} required />
          </label>
          <label>
            <span>Kind</span>
            <select name="kind" defaultValue="invoice">
              {DOC_KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Title</span>
            <input name="title" maxLength={200} placeholder="Leave blank to use the file name" />
          </label>
          {!leadId && orders && orders.length > 0 && (
            <label className="is-wide">
              <span>Order</span>
              <select name="lead_id" defaultValue={orders[0].id}>
                {orders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
                <option value="">Not for one order</option>
              </select>
            </label>
          )}
          <label>
            <span>Invoice no.</span>
            <input name="invoice_number" maxLength={40} />
          </label>
          <label>
            <span>Amount</span>
            <input name="amount" inputMode="decimal" placeholder="$0.00" maxLength={20} />
          </label>
          <label>
            <span>Paid on</span>
            <input name="paid_on" type="date" />
          </label>
          <label>
            <span>Paid by</span>
            <input name="payment_method" maxLength={80} placeholder="Check #84, card, cash…" />
          </label>
          <div className="catering-doc-form-foot is-wide">
            <button type="submit" className="btn btn-warm btn-sm" disabled={busy}>
              {busy ? 'Uploading…' : 'Save file'}
            </button>
          </div>
        </form>
      </details>
      <Status state={msg} />
    </>
  );
}

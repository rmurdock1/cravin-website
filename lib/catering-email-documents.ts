import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { CATERING_DOC_BUCKET, CATERING_DOC_MAX_BYTES, CATERING_DOC_MIME } from '@/lib/catering';
import type { EmailDocument } from '@/lib/catering-email-proposal';
import type { GmailMessage, GmailPart } from '@/lib/catering-email-parse';
import { gmailRequest } from '@/lib/google';

// SERVER-ONLY. Saves the invoices, order forms and receipts attached to a
// catering email to the customer's Invoices (catering_documents and the private
// catering-documents bucket), so staff don't have to download and upload them.
// Claude picks which attachments count (EmailProposal.documents); this file
// fetches them from Gmail and files them. Saving the same email twice does
// nothing the second time: each file's storage path comes from the Gmail
// message id and file name.

export interface GmailAttachment {
  file_name: string;
  mime_type: string;
  attachment_id: string;
  size: number;
}

const BY_EXTENSION: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
};

/** The type the bucket knows the file by, or null for files it doesn't take.
 *  Mail apps often send PDFs as application/octet-stream, so the extension counts too. */
export function docMime(fileName: string, mimeType: string | undefined): string | null {
  const m = (mimeType ?? '').toLowerCase();
  if (CATERING_DOC_MIME.includes(m)) return m;
  const ext = fileName.toLowerCase().split('.').pop() ?? '';
  return BY_EXTENSION[ext] ?? null;
}

/** Attachments of a Gmail message the documents bucket can hold. */
export function gmailAttachments(payload: GmailPart | undefined): GmailAttachment[] {
  const out: GmailAttachment[] = [];
  const walk = (p: GmailPart | undefined) => {
    if (!p) return;
    const id = p.body?.attachmentId;
    if (p.filename && id) {
      const mime = docMime(p.filename, p.mimeType);
      const size = p.body?.size ?? 0;
      if (mime && size > 0 && size <= CATERING_DOC_MAX_BYTES) out.push({ file_name: p.filename, mime_type: mime, attachment_id: id, size });
    }
    p.parts?.forEach(walk);
  };
  walk(payload);
  return out;
}

/** Attachment names the intake added to the end of a stored email body. */
export function attachmentNamesFromBody(body: string | null): string[] {
  const m = /\n\[Attachments: ([^\]\n]+)\]\s*$/.exec(body ?? '');
  return m ? m[1].split(', ').map((s) => s.trim()).filter(Boolean) : [];
}

/** Storage path in the shape the upload form uses (customer id / uuid-name),
 *  with the uuid made from the message and file so a second save finds the first. */
export function emailDocPath(customerId: string, gmailMessageId: string, fileName: string): string {
  const h = createHash('sha256').update(`${gmailMessageId}\n${fileName}`).digest('hex');
  const uuid = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
  const safe = fileName.replace(/[^\w.\-]+/g, '_').replace(/_+/g, '_').slice(-120) || 'file';
  return `${customerId}/${uuid}-${safe}`;
}

const KIND_LABEL: Record<EmailDocument['kind'], string> = {
  invoice: 'Invoice',
  order_form: 'Order form',
  receipt: 'Receipt',
  event_sign: 'Event sign',
  other: 'Tax-exempt form',
};

export interface EmailForDocs {
  gmail_message_id: string;
  subject: string | null;
}

/** Saves the attachments Claude named to the customer, and the order when one
 *  is given. Returns the file names saved now (not ones saved before). */
export async function saveEmailDocuments(
  db: SupabaseClient,
  email: EmailForDocs,
  docs: EmailDocument[] | undefined,
  customerId: string,
  leadId: string | null
): Promise<string[]> {
  if (!docs?.length || email.gmail_message_id.startsWith('quo:')) return [];
  const res = await gmailRequest('GET', `/messages/${email.gmail_message_id}?format=full`);
  if (res.status === 404) return [];
  if (res.status >= 300) throw new Error(`Gmail would not give the email's attachments (${res.status}).`);
  const files = gmailAttachments((res.body as unknown as GmailMessage).payload);

  const saved: string[] = [];
  for (const doc of docs) {
    const file = files.find((f) => f.file_name === doc.file_name);
    if (!file) continue;
    const path = emailDocPath(customerId, email.gmail_message_id, file.file_name);
    const { data: already } = await db.from('catering_documents').select('id').eq('storage_path', path).maybeSingle();
    if (already) continue;

    const got = await gmailRequest('GET', `/messages/${email.gmail_message_id}/attachments/${file.attachment_id}`);
    const data = (got.body as { data?: string } | null)?.data;
    if (got.status >= 300 || !data) throw new Error(`Gmail would not give ${file.file_name} (${got.status}).`);
    const bytes = Buffer.from(data.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

    const up = await db.storage.from(CATERING_DOC_BUCKET).upload(path, bytes, { contentType: file.mime_type, upsert: true });
    if (up.error) throw new Error(`Could not store ${file.file_name}: ${up.error.message}`);
    const { error } = await db.from('catering_documents').insert({
      customer_id: customerId,
      lead_id: leadId,
      kind: doc.kind,
      title: `${KIND_LABEL[doc.kind]} from email: ${email.subject ?? file.file_name}`.slice(0, 200),
      note: 'Saved automatically from the catering inbox.',
      storage_path: path,
      file_name: file.file_name.slice(0, 200),
      mime_type: file.mime_type,
      size_bytes: bytes.length,
      source_url: `https://mail.google.com/mail/u/0/#all/${email.gmail_message_id}`,
      uploaded_by: null,
    });
    if (error) {
      await db.storage.from(CATERING_DOC_BUCKET).remove([path]);
      if (error.code === '23505') continue; // saved by a run at the same moment
      throw new Error(`Could not save ${file.file_name}: ${error.message}`);
    }
    saved.push(file.file_name);
  }
  if (saved.length && leadId) {
    await db.from('catering_lead_events').insert({
      lead_id: leadId,
      type: 'note',
      body: `Saved from email to the customer's Invoices: ${saved.join(', ')}`,
    });
  }
  return saved;
}

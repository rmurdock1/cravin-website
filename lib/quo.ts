import { createHmac, timingSafeEqual } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { decryptToken, encryptToken } from '@/lib/google';

// SERVER-ONLY. Quo (the catering phone line): its API, and checks on the
// webhooks it sends. Docs: https://www.quo.com/docs (API version 2026-03-30).
// The API key is QUO_API_KEY in Netlify. The webhook's signing secret comes back
// once, when the webhook is created from Catering > Settings, and is stored
// encrypted in public.quo_connection.

const QUO_API = 'https://api.quo.com';
const API_VERSION = '2026-03-30';
/** Quo's example rejects webhooks signed more than 5 minutes ago. */
const MAX_AGE_SECONDS = 5 * 60;

export const QUO_EVENTS = ['call.transcript.completed', 'call.summary.completed'] as const;

export const quoConfigured = () => Boolean(process.env.QUO_API_KEY);

async function quo<T>(path: string, init: RequestInit = {}): Promise<T> {
  const key = process.env.QUO_API_KEY;
  if (!key) throw new Error('QUO_API_KEY is not set in Netlify.');
  const res = await fetch(`${QUO_API}${path}`, {
    ...init,
    // Quo takes the key as is, with no "Bearer".
    headers: { Authorization: key, 'Quo-Api-Version': API_VERSION, 'Content-Type': 'application/json', ...init.headers },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Quo ${init.method ?? 'GET'} ${path.split('?')[0]} failed (${res.status}) ${text.slice(0, 200)}`);
  }
  return (res.status === 204 ? null : await res.json()) as T;
}

// ---------- Webhook signatures ----------

/**
 * Quo signs `{webhook-id}.{webhook-timestamp}.{raw body}` with HMAC-SHA256. The
 * secret is `whsec_` plus the base64 key; `webhook-signature` holds one or more
 * space-separated `v1,<base64>` entries.
 */
export function verifyQuoSignature(
  rawBody: string,
  headers: { id: string | null; timestamp: string | null; signature: string | null },
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000)
): boolean {
  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowSeconds - ts) > MAX_AGE_SECONDS) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  const expected = Buffer.from(createHmac('sha256', key).update(`${id}.${timestamp}.${rawBody}`).digest('base64'));
  return signature.split(' ').some((entry) => {
    const [version, sig] = entry.split(',');
    if (version !== 'v1' || !sig) return false;
    const got = Buffer.from(sig);
    return got.length === expected.length && timingSafeEqual(got, expected);
  });
}

// ---------- Calls ----------

export interface QuoCall {
  id: string;
  direction: 'incoming' | 'outgoing';
  status: string;
  participants: { phoneNumber: string; actorId: string | null }[];
  createdAt: string;
  completedAt: string | null;
  duration: number | null;
}

export interface QuoDialogue {
  content: string;
  start: number;
  end: number;
  identifier: string | null; // the outside speaker's number
  userId: string | null; // a Quo user (staff)
}

export interface QuoTranscript {
  callId: string;
  status: 'absent' | 'in-progress' | 'completed' | 'failed';
  dialogue: QuoDialogue[] | null;
}

export interface QuoSummary {
  callId: string;
  status: 'absent' | 'in-progress' | 'completed' | 'failed';
  summary: string[] | null;
  nextSteps: string[] | null;
}

export const getCall = async (id: string) => (await quo<{ data: QuoCall }>(`/calls/${encodeURIComponent(id)}`)).data;

export const getTranscript = async (id: string) =>
  (await quo<{ data: QuoTranscript }>(`/v1/call-transcripts/${encodeURIComponent(id)}`)).data;

/** Null when Quo has no summary for the call (it can come later, or never on a short call). */
export async function getSummary(id: string): Promise<QuoSummary | null> {
  try {
    return (await quo<{ data: QuoSummary }>(`/v1/call-summaries/${encodeURIComponent(id)}`)).data;
  } catch {
    return null;
  }
}

/** Quo's summary and next steps as plain lines, or null when there is none. */
export function summaryText(s: Pick<QuoSummary, 'summary' | 'nextSteps'> | null): string | null {
  if (!s) return null;
  const lines = [
    ...(s.summary ?? []).map((l) => `- ${l}`),
    ...(s.nextSteps?.length ? ['Next steps:', ...s.nextSteps.map((l) => `- ${l}`)] : []),
  ];
  return lines.length ? lines.join('\n') : null;
}

/** "4 min 12 s" */
export function formatDuration(seconds: number | null): string {
  if (!seconds || seconds < 0) return 'length unknown';
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return m ? `${m} min${s ? ` ${s} s` : ''}` : `${s} s`;
}

/** The transcript as staff read it: one line per turn, "Cravin" for staff, "Customer" for the caller. */
export function transcriptText(dialogue: QuoDialogue[]): string {
  const lines: string[] = [];
  let last = '';
  for (const d of dialogue) {
    const text = d.content.trim();
    if (!text) continue;
    const who = d.userId ? 'Cravin' : 'Customer';
    if (who === last) lines[lines.length - 1] += ` ${text}`;
    else lines.push(`${who}: ${text}`);
    last = who;
  }
  return lines.join('\n');
}

// ---------- The webhook that sends calls to the site ----------

export interface QuoConnection {
  webhook_id: string;
  webhook_secret: string; // encrypted
  connected_at: string;
  last_event_at: string | null;
  last_error: string | null;
  last_error_at: string | null;
}

export async function getQuoConnection(db: SupabaseClient): Promise<QuoConnection | null> {
  const { data, error } = await db
    .from('quo_connection')
    .select('webhook_id, webhook_secret, connected_at, last_event_at, last_error, last_error_at')
    .eq('id', 1)
    .maybeSingle();
  return error ? null : (data as QuoConnection | null);
}

export const quoSecret = (c: QuoConnection) => decryptToken(c.webhook_secret);

/** Creates the Quo webhook for call transcripts and summaries and saves its secret. */
export async function connectQuo(db: SupabaseClient, url: string, userId: string): Promise<void> {
  const existing = await getQuoConnection(db);
  if (existing) await disconnectQuo(db);
  const { data } = await quo<{ data: { id: string; key: string } }>('/webhooks', {
    method: 'POST',
    body: JSON.stringify({ events: QUO_EVENTS, url, label: 'Cravin website: catering calls', status: 'enabled' }),
  });
  const { error } = await db.from('quo_connection').upsert({
    id: 1,
    webhook_id: data.id,
    webhook_secret: encryptToken(data.key),
    connected_by: userId,
    connected_at: new Date().toISOString(),
    last_event_at: null,
    last_error: null,
    last_error_at: null,
  });
  if (error) {
    // Without the secret the webhook is useless, so take it back off Quo.
    await quo(`/webhooks/${encodeURIComponent(data.id)}`, { method: 'DELETE' }).catch(() => undefined);
    throw new Error(`Could not save the Quo connection. Has migration 0017 been applied? (${error.message})`);
  }
}

/** Removes the webhook from Quo (if it is still there) and forgets it here. */
export async function disconnectQuo(db: SupabaseClient): Promise<void> {
  const c = await getQuoConnection(db);
  if (c) await quo(`/webhooks/${encodeURIComponent(c.webhook_id)}`, { method: 'DELETE' }).catch(() => undefined);
  await db.from('quo_connection').delete().eq('id', 1);
}

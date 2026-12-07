import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { brand } from '@/lib/site-data';

// SERVER-ONLY. The site's link to the catering@cravinjc.com Google account.
//
// An Admin connects the account once from Catering > Settings (OAuth, see
// app/api/google). Google returns a refresh token, which is encrypted here and
// kept in public.google_connections, a table only the service role can read.
// Each call trades it for a short-lived access token.
//
// The encryption key is derived from the service-role key, the same way the
// cron token is (lib/cron-auth.ts), so there is no extra secret to manage. If
// the service-role key is ever rotated, connect the Google account again.

export const GOOGLE_CONNECTION_ID = 'catering';
export const CATERING_GOOGLE_ACCOUNT = 'catering@cravinjc.com';

export const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events';
/** Read-only: email intake never sends, labels or deletes mail. */
export const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
/** Calendar sync needs the calendar scope; email intake also needs Gmail. */
export const GOOGLE_SCOPES = ['openid', 'email', CALENDAR_SCOPE, GMAIL_SCOPE];

export const googleConfigured = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

function tokenKey(): Buffer {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY is missing');
  return createHmac('sha256', key).update('google-refresh-token').digest();
}

export function encryptToken(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', tokenKey(), iv);
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), body.toString('base64url')].join('.');
}

export function decryptToken(sealed: string): string {
  const [v, iv, tag, body] = sealed.split('.');
  if (v !== 'v1' || !iv || !tag || !body) throw new Error('Unreadable token');
  const decipher = createDecipheriv('aes-256-gcm', tokenKey(), Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(body, 'base64url')), decipher.final()]).toString('utf8');
}

export interface GoogleConnection {
  account_email: string;
  scopes: string[];
  calendar_id: string;
  connected_at: string;
  last_error: string | null;
  last_error_at: string | null;
  gmail_enabled: boolean;
  gmail_history_id: string | null;
  gmail_watch_expires_at: string | null;
  gmail_checked_at: string | null;
}

/** The connected account, without the token. Null when nobody has connected one. */
export async function getGoogleConnection(): Promise<GoogleConnection | null> {
  const db = createAdminClient();
  const base = 'account_email, scopes, calendar_id, connected_at, last_error, last_error_at';
  const full = await db
    .from('google_connections')
    .select(`${base}, gmail_enabled, gmail_history_id, gmail_watch_expires_at, gmail_checked_at`)
    .eq('id', GOOGLE_CONNECTION_ID)
    .maybeSingle();
  if (!full.error) return (full.data as GoogleConnection | null) ?? null;
  // Before migration 0015 the Gmail columns don't exist yet.
  const { data } = await db.from('google_connections').select(base).eq('id', GOOGLE_CONNECTION_ID).maybeSingle();
  return data
    ? { ...(data as Omit<GoogleConnection, 'gmail_enabled'>), gmail_enabled: false, gmail_history_id: null, gmail_watch_expires_at: null, gmail_checked_at: null }
    : null;
}

// ---------- OAuth ----------

/** Where Google sends the browser back. On Netlify request.url carries the
 *  internal deploy host, so production always uses the public domain (see
 *  app/auth/callback/route.ts). `${origin}/api/google/callback` must be listed
 *  in the Google Cloud OAuth client. */
export const googleOrigin = (request: Request) =>
  process.env.NODE_ENV === 'production' ? brand.domain : new URL(request.url).origin;

export function authUrl(redirectUri: string, state: string): string {
  const p = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID ?? '',
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: GOOGLE_SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent', // always return a refresh token, even on a second connect
    include_granted_scopes: 'true',
    login_hint: CATERING_GOOGLE_ACCOUNT,
    hd: 'cravinjc.com',
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  id_token?: string;
  error?: string;
  error_description?: string;
}

async function tokenRequest(params: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID ?? '',
      client_secret: process.env.GOOGLE_CLIENT_SECRET ?? '',
      ...params,
    }),
    cache: 'no-store',
  });
  return (await res.json().catch(() => ({ error: `HTTP ${res.status}` }))) as TokenResponse;
}

/** Trades the code from Google's consent screen for tokens and the account's email. */
export async function exchangeCode(code: string, redirectUri: string) {
  const t = await tokenRequest({ code, redirect_uri: redirectUri, grant_type: 'authorization_code' });
  if (t.error || !t.access_token) throw new Error(t.error_description || t.error || 'Google did not return a token');
  // The id_token came straight from Google over TLS, so its payload can be read without re-verifying.
  const payload = t.id_token ? JSON.parse(Buffer.from(t.id_token.split('.')[1] ?? '', 'base64url').toString('utf8')) : {};
  return {
    refreshToken: t.refresh_token ?? null,
    email: typeof payload.email === 'string' ? payload.email.toLowerCase() : null,
    scopes: (t.scope ?? '').split(' ').filter(Boolean),
  };
}

export async function revokeToken(sealed: string) {
  try {
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(decryptToken(sealed))}`, { method: 'POST' });
  } catch {
    // Already revoked or unreadable: removing the row is what matters.
  }
}

// ---------- Access tokens ----------

let cached: { token: string; expires: number } | null = null;

export class GoogleNotConnected extends Error {
  constructor() {
    super('The catering Google account is not connected.');
  }
}

async function accessToken(): Promise<{ token: string; calendarId: string }> {
  const admin = createAdminClient();
  const { data } = await admin
    .from('google_connections')
    .select('refresh_token_enc, calendar_id')
    .eq('id', GOOGLE_CONNECTION_ID)
    .maybeSingle();
  if (!data || !googleConfigured()) throw new GoogleNotConnected();
  if (cached && cached.expires > Date.now() + 60_000) return { token: cached.token, calendarId: data.calendar_id };

  const t = await tokenRequest({ refresh_token: decryptToken(data.refresh_token_enc), grant_type: 'refresh_token' });
  if (t.error || !t.access_token) {
    const message =
      t.error === 'invalid_grant'
        ? 'Google no longer accepts the saved sign-in. Connect the catering account again in Catering > Settings.'
        : t.error_description || t.error || 'Google did not return a token';
    await admin
      .from('google_connections')
      .update({ last_error: message, last_error_at: new Date().toISOString() })
      .eq('id', GOOGLE_CONNECTION_ID);
    throw new Error(message);
  }
  cached = { token: t.access_token, expires: Date.now() + (t.expires_in ?? 3600) * 1000 };
  return { token: t.access_token, calendarId: data.calendar_id };
}

/** Forget the cached access token (after connecting a different account). */
export const clearGoogleCache = () => {
  cached = null;
};

// ---------- API calls ----------

export interface GoogleResult {
  status: number;
  body: Record<string, unknown> | null;
}
/** The calendar code uses this name. */
export type CalendarResult = GoogleResult;

async function googleFetch(url: string, method: string, body?: unknown, timeoutMs = 6_000): Promise<GoogleResult> {
  const { token } = await accessToken();
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  let json: Record<string, unknown> | null = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, body: json };
}

/** One Calendar API call against the connected calendar. `path` starts after /events. */
export async function calendarRequest(method: string, path: string, body?: unknown): Promise<GoogleResult> {
  const { calendarId } = await accessToken();
  return googleFetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events${path}`,
    method,
    body
  );
}

/** One Gmail API call for the connected mailbox. `path` starts after /users/me. */
export async function gmailRequest(method: string, path: string, body?: unknown): Promise<GoogleResult> {
  return googleFetch(`https://gmail.googleapis.com/gmail/v1/users/me${path}`, method, body, 10_000);
}

import { createHmac, timingSafeEqual } from 'node:crypto';

// Netlify functions and Google prove a call is ours with a token derived from
// the service-role key, so there is no extra secret to set up and the key itself
// never travels. Each use has its own label, so one token can't be reused for
// another job. Keep the labels in step with netlify/functions/*.mts.

export type TokenLabel = 'catering-cron' | 'catering-email-worker' | 'gmail-push';

export function signedToken(label: TokenLabel): string | null {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return key ? createHmac('sha256', key).update(label).digest('hex') : null;
}

export function tokenMatches(got: string | null | undefined, label: TokenLabel): boolean {
  const expected = signedToken(label);
  if (!expected || !got || got.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(expected));
}

const bearer = (request: Request) => (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');

export const cronToken = () => signedToken('catering-cron');

export const isCronRequest = (request: Request) => tokenMatches(bearer(request), 'catering-cron');

export const isEmailWorkerRequest = (request: Request) => tokenMatches(bearer(request), 'catering-email-worker');

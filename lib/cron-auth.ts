import { createHmac, timingSafeEqual } from 'node:crypto';

// The scheduled Netlify function proves it is ours with a token derived from the
// service-role key, so there is no extra secret to set up and the key itself
// never travels. Keep in step with netlify/functions/catering-cron.mts.
export function cronToken(): string | null {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return key ? createHmac('sha256', key).update('catering-cron').digest('hex') : null;
}

export function isCronRequest(request: Request): boolean {
  const expected = cronToken();
  const got = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!expected || got.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(expected));
}

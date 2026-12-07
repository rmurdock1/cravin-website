import { createHmac, timingSafeEqual } from 'node:crypto';

// Netlify Background Function (up to 15 minutes): works through new catering@
// emails. Woken by Gmail push (app/api/google/gmail-push) and by the catering
// cron. Each step is a call to /api/catering/email-intake, which reads new mail
// and asks Claude about a few emails; the loop stops when nothing is left.
//
// The token is an HMAC of the service-role key, like the cron's (see
// lib/cron-auth.ts, label 'catering-email-worker').

const LIMIT_MS = 13 * 60_000;

const cateringEmailWorker = async (req: Request) => {
  const base = process.env.URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) {
    console.error('email worker: URL or SUPABASE_SERVICE_ROLE_KEY missing');
    return;
  }
  const token = createHmac('sha256', key).update('catering-email-worker').digest('hex');
  const got = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (got.length !== token.length || !timingSafeEqual(Buffer.from(got), Buffer.from(token))) {
    console.error('email worker: bad token');
    return;
  }

  const stopAt = Date.now() + LIMIT_MS;
  let failures = 0;
  for (let step = 1; Date.now() < stopAt; step++) {
    const res = await fetch(`${base}/api/catering/email-intake`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    }).catch((e: unknown) => {
      console.error('email worker: step failed:', e instanceof Error ? e.message : e);
      return null;
    });
    const body = res ? ((await res.json().catch(() => ({}))) as { remaining?: boolean; error?: string }) : {};
    console.log('email worker step', step, res?.status, JSON.stringify(body).slice(0, 300));
    if (!res?.ok || body.error) {
      if (++failures >= 2) return; // the cron tries again in 30 minutes
      continue;
    }
    if (!body.remaining) return;
  }
};

export default cateringEmailWorker;

export const config = { background: true };

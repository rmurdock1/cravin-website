import { createHmac } from 'node:crypto';

// Netlify Scheduled Function: every 30 minutes, ask the site to run the catering
// jobs (reminders, email retries, daily Netlify Forms check). The work itself
// lives in app/api/catering/cron so it shares the app's code. Scheduled
// functions run only on the published production deploy.
//
// The token is an HMAC of the service-role key (see lib/cron-auth.ts), so no
// extra secret is needed.

const cateringCron = async () => {
  const base = process.env.URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) {
    console.error('catering-cron: URL or SUPABASE_SERVICE_ROLE_KEY missing');
    return;
  }
  const token = createHmac('sha256', key).update('catering-cron').digest('hex');
  const res = await fetch(`${base}/api/catering/cron`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  console.log('catering-cron:', res.status, (await res.text()).slice(0, 300));
};

export default cateringCron;

export const config = { schedule: '*/30 * * * *' };

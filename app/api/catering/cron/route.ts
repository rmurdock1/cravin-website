import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { runCateringCron } from '@/lib/catering-notify';
import { isCronRequest } from '@/lib/cron-auth';

// Called every 30 minutes by netlify/functions/catering-cron.mts: retries
// failed catering emails, sends "still needs a reply" reminders, and once a day
// checks Netlify Forms against the database. See lib/catering-notify.ts.
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (!isCronRequest(request)) return NextResponse.json({ ok: false }, { status: 401 });
  const result = await runCateringCron(createAdminClient());
  return NextResponse.json({ ok: true, ...result });
}

import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { runCateringCron } from '@/lib/catering-notify';
import { isCronRequest } from '@/lib/cron-auth';
import { sweepCalendar } from '@/lib/catering-calendar-sync';

// Called every 30 minutes by netlify/functions/catering-cron.mts: retries
// failed catering emails, sends "still needs a reply" reminders, and once a day
// checks Netlify Forms against the database. See lib/catering-notify.ts. Then
// brings the catering@ Google Calendar up to date (lib/catering-calendar-sync.ts).
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (!isCronRequest(request)) return NextResponse.json({ ok: false }, { status: 401 });
  const db = createAdminClient();
  const result = await runCateringCron(db);
  const calendar = await sweepCalendar(db, 100, 15_000);
  return NextResponse.json({ ok: true, ...result, calendar });
}

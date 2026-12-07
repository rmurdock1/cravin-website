import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { runCateringCron } from '@/lib/catering-notify';
import { isCronRequest } from '@/lib/cron-auth';
import { sweepCalendar } from '@/lib/catering-calendar-sync';
import { kickEmailWorker, runEmailIntake } from '@/lib/catering-email-sync';

// Called every 30 minutes by netlify/functions/catering-cron.mts: retries
// failed catering emails, sends "still needs a reply" reminders, and once a day
// checks Netlify Forms against the database. See lib/catering-notify.ts. Then
// brings the catering@ Google Calendar up to date (lib/catering-calendar-sync.ts)
// and checks the catering@ inbox: renews Gmail push, saves new mail and wakes
// the email worker if anything is waiting (lib/catering-email-sync.ts).
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (!isCronRequest(request)) return NextResponse.json({ ok: false }, { status: 401 });
  const db = createAdminClient();
  const result = await runCateringCron(db);
  const calendar = await sweepCalendar(db, 100, 15_000);
  // Budget 0: save new mail only. Claude reads it in the background worker.
  const email = await runEmailIntake(0, { renew: true });
  if (email.remaining) await kickEmailWorker();
  return NextResponse.json({ ok: true, ...result, calendar, email });
}

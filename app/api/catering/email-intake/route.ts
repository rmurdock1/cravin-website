import { NextResponse } from 'next/server';
import { isEmailWorkerRequest } from '@/lib/cron-auth';
import { runEmailIntake } from '@/lib/catering-email-sync';

// One step of email intake, called repeatedly by the background worker
// (netlify/functions/catering-email-worker.mts): reads new mail, then asks
// Claude about waiting emails for up to about 30 seconds. `remaining` tells the
// worker whether to call again.
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (!isEmailWorkerRequest(request)) return NextResponse.json({ ok: false }, { status: 401 });
  const result = await runEmailIntake(45_000);
  return NextResponse.json({ ok: !result.error, ...result });
}

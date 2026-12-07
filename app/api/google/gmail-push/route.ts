import { NextResponse } from 'next/server';
import { tokenMatches } from '@/lib/cron-auth';
import { kickEmailWorker } from '@/lib/catering-email-sync';

// Google Pub/Sub calls this when the catering@ inbox changes (Gmail push, see
// lib/catering-email-sync.ts). The message only says "something changed", so
// nothing in it is trusted: this wakes the background worker, which reads the
// inbox itself. The token in the URL is set on the Pub/Sub subscription.
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (!tokenMatches(new URL(request.url).searchParams.get('token'), 'gmail-push')) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  await kickEmailWorker();
  // Any 2xx tells Pub/Sub the message was received, so it isn't sent again.
  return new NextResponse(null, { status: 204 });
}

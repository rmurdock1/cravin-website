import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getQuoConnection, quoSecret, verifyQuoSignature } from '@/lib/quo';
import { storeCall } from '@/lib/catering-calls';
import { kickEmailWorker } from '@/lib/catering-email-sync';

// Quo calls this when a call on the catering line has its transcript or summary
// ready (the webhook is created from Catering > Settings). Every request must
// carry Quo's signature. The event only names the call; the call itself is
// fetched from Quo's API, then Claude reads it with the waiting emails.
//
// Any 2xx tells Quo the event arrived. A 5xx makes Quo try again later (for
// about a day), which covers a short outage or a migration not yet applied.
export const dynamic = 'force-dynamic';

interface QuoEvent {
  type?: string;
  data?: { resource?: { callId?: string } };
}

export async function POST(request: Request) {
  const raw = await request.text();
  const db = createAdminClient();
  const conn = await getQuoConnection(db);
  if (!conn) return NextResponse.json({ ok: false, error: 'not connected' }, { status: 401 });

  const signed = verifyQuoSignature(
    raw,
    {
      id: request.headers.get('webhook-id'),
      timestamp: request.headers.get('webhook-timestamp'),
      signature: request.headers.get('webhook-signature'),
    },
    quoSecret(conn)
  );
  if (!signed) return NextResponse.json({ ok: false }, { status: 401 });

  let event: QuoEvent;
  try {
    event = JSON.parse(raw) as QuoEvent;
  } catch {
    return NextResponse.json({ ok: false, error: 'bad json' }, { status: 400 });
  }
  const callId = event.data?.resource?.callId;
  if (!callId || !/^AC[\w-]+$/.test(callId)) return NextResponse.json({ ok: true, ignored: event.type ?? 'unknown' });

  try {
    const result = await storeCall(db, callId);
    await db.from('quo_connection').update({ last_event_at: new Date().toISOString(), last_error: null }).eq('id', 1);
    if (result === 'new') await kickEmailWorker();
    return NextResponse.json({ ok: true, result });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error('quo webhook:', callId, message);
    await db
      .from('quo_connection')
      .update({ last_error: message.slice(0, 500), last_error_at: new Date().toISOString() })
      .eq('id', 1);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

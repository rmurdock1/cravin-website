import { NextResponse } from 'next/server';
import { isEmailWorkerRequest } from '@/lib/cron-auth';
import { runEmailIntake } from '@/lib/catering-email-sync';
import { saveEmailDocuments } from '@/lib/catering-email-documents';
import { cleanDocuments } from '@/lib/catering-email-proposal';
import { createAdminClient } from '@/lib/supabase/admin';

// One step of email intake, called repeatedly by the background worker
// (netlify/functions/catering-email-worker.mts): reads new mail, then asks
// Claude about waiting emails for up to about 30 seconds. `remaining` tells the
// worker whether to call again.
//
// With {"action": "save-documents", "email_id", "documents": [{file_name, kind}]}
// it instead files the named attachments of an already-read email on its
// customer, for emails read before attachments were saved automatically.
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (!isEmailWorkerRequest(request)) return NextResponse.json({ ok: false }, { status: 401 });
  const input = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (input?.action === 'save-documents') return saveDocuments(input);
  const result = await runEmailIntake(45_000);
  return NextResponse.json({ ok: !result.error, ...result });
}

async function saveDocuments(input: Record<string, unknown>) {
  const db = createAdminClient();
  const { data: email } = await db
    .from('catering_emails')
    .select('gmail_message_id, subject, matched_customer_id, matched_lead_id, applied_lead_id')
    .eq('id', String(input.email_id ?? ''))
    .maybeSingle();
  if (!email?.matched_customer_id) return NextResponse.json({ ok: false, error: 'Email not found or no customer.' }, { status: 404 });
  try {
    const saved = await saveEmailDocuments(
      db,
      email,
      cleanDocuments(input.documents),
      email.matched_customer_id,
      email.applied_lead_id ?? email.matched_lead_id ?? null
    );
    return NextResponse.json({ ok: true, saved });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

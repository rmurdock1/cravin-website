import type { SupabaseClient } from '@supabase/supabase-js';
import { CATERING_MAILBOX } from '@/lib/catering-email-parse';
import { formatPhone, normalizePhone } from '@/lib/catering-customers';
import { brand } from '@/lib/site-data';
import { formatDuration, getCall, getSummary, getTranscript, summaryText, transcriptText, type QuoCall } from '@/lib/quo';

// SERVER-ONLY. A finished call on the catering line becomes a row in
// catering_emails (channel 'call'), so it goes through the same Claude reading,
// Inbox review and automatic stage moves as email. Quo's events can arrive in
// any order and more than once, so every event fetches the call afresh and the
// row is keyed by the call id.

/** The customer's number on a call: the participant that is not our line. */
export function customerPhone(call: Pick<QuoCall, 'participants'>): string | null {
  const ours = brand.cateringPhone;
  const other = call.participants.map((p) => normalizePhone(p.phoneNumber)).find((p) => p && p !== ours);
  return other ?? null;
}

export const callRowId = (callId: string) => `quo:${callId}`;

/**
 * Saves or updates the call. Returns 'new' when a call is ready for Claude for
 * the first time, 'updated' when only Quo's summary changed, and 'waiting' when
 * the transcript is not ready (a later event brings it).
 */
export async function storeCall(db: SupabaseClient, callId: string): Promise<'new' | 'updated' | 'waiting'> {
  const [call, transcript, summary] = await Promise.all([getCall(callId), getTranscript(callId), getSummary(callId)]);
  const quoSummary = summary?.status === 'completed' ? summaryText(summary) : null;

  const { data: existing } = await db.from('catering_emails').select('id').eq('gmail_message_id', callRowId(callId)).maybeSingle();
  if (existing) {
    // Already read (or waiting): keep Claude's work, just add Quo's summary if it is new.
    if (quoSummary) await db.from('catering_emails').update({ call_summary: quoSummary }).eq('id', existing.id);
    return 'updated';
  }

  const text = transcript.status === 'completed' && transcript.dialogue?.length ? transcriptText(transcript.dialogue) : '';
  if (!text) return 'waiting';

  const phone = customerPhone(call);
  const shown = phone ? formatPhone(phone) : 'an unknown number';
  const incoming = call.direction === 'incoming';
  const length = formatDuration(call.duration);
  const { error } = await db.from('catering_emails').insert({
    gmail_message_id: callRowId(callId),
    received_at: call.completedAt ?? call.createdAt,
    channel: 'call',
    call_direction: call.direction,
    call_phone: phone,
    call_duration: call.duration,
    call_summary: quoSummary,
    // The Inbox shows these like an email's sender and subject. A call we made
    // reads as "sent by us", like a reply sent from the catering inbox.
    from_name: incoming ? shown : 'Catering line',
    from_email: incoming ? null : CATERING_MAILBOX,
    to_emails: incoming ? 'Catering line' : shown,
    subject: incoming ? `Phone call from ${shown}, ${length}` : `Phone call to ${shown}, ${length}`,
    snippet: (quoSummary ?? text).slice(0, 300),
    body_text: text.slice(0, 20_000),
    status: 'pending',
  });
  // Another event for the same call got there first.
  if (error?.code === '23505') return 'updated';
  if (error) throw new Error(`Could not save the call: ${error.message}`);
  return 'new';
}

// Server-only email sending behind one small interface, so the provider can be
// swapped without touching the callers. Today it is Resend (resend.com), called
// over plain HTTPS: no SDK.
//
// Env (Netlify > Site configuration > Environment variables):
//   RESEND_API_KEY  required to send anything; without it every send returns
//                   { ok: false, error: 'not configured' } and nothing leaves.
//   MAIL_FROM       optional sender address on the verified domain
//                   (default catering@cravinjc.com).

export interface MailMessage {
  to: string[];
  subject: string;
  text: string;
  html: string;
  fromName: string;
  replyTo?: string;
  /** Same key = same email: the provider drops a repeat within 24 hours. */
  idempotencyKey?: string;
}

export type MailResult = { ok: true; id: string | null } | { ok: false; error: string };

export const mailConfigured = () => Boolean(process.env.RESEND_API_KEY);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Send one email. Retries up to 3 attempts with backoff on network errors,
 *  rate limits and provider errors; never throws. */
export async function sendMail(msg: MailMessage): Promise<MailResult> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { ok: false, error: 'not configured' };
  const to = msg.to.filter(Boolean);
  if (!to.length) return { ok: false, error: 'no recipients' };

  const fromAddress = process.env.MAIL_FROM || 'catering@cravinjc.com';
  // Quotes keep a comma or period in the display name from breaking the header.
  const from = `"${msg.fromName.replace(/["\\\r\n]/g, '')}" <${fromAddress}>`;
  const body = JSON.stringify({
    from,
    to,
    subject: msg.subject,
    text: msg.text,
    html: msg.html,
    ...(msg.replyTo ? { reply_to: msg.replyTo } : {}),
    // Lets email intake skip the copies Gmail keeps of these (lib/catering-email-parse.ts).
    headers: { 'X-Cravin-Catering-Tool': '1' },
  });

  let lastError = 'unknown error';
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
          ...(msg.idempotencyKey ? { 'Idempotency-Key': msg.idempotencyKey } : {}),
        },
        body,
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const data = (await res.json().catch(() => null)) as { id?: string } | null;
        return { ok: true, id: data?.id ?? null };
      }
      const detail = (await res.text().catch(() => '')).slice(0, 300);
      lastError = `HTTP ${res.status}${detail ? `: ${detail}` : ''}`;
      // A 4xx other than rate limiting won't get better on retry.
      if (res.status < 500 && res.status !== 429) break;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
    if (attempt < 3) await sleep(attempt * 700);
  }
  console.error('sendMail failed:', lastError);
  return { ok: false, error: lastError };
}

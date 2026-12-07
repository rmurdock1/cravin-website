import { timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { requireOwner } from '@/lib/admin-auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { logCateringAudit } from '@/lib/catering-server';
import { CALENDAR_SCOPE, clearGoogleCache, encryptToken, exchangeCode, GOOGLE_CONNECTION_ID, googleOrigin } from '@/lib/google';

// Step 2 of connecting the catering@ Google account: Google sends the browser
// back here with a one-time code. Trade it for a refresh token, encrypt it and
// save it. Only cravinjc.com accounts are accepted.
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const ctx = await requireOwner();
  const origin = googleOrigin(request);
  const back = (result: string) => {
    const res = NextResponse.redirect(`${origin}/admin/catering/settings?google=${encodeURIComponent(result)}#google`);
    res.cookies.delete({ name: 'google_oauth_state', path: '/api/google' });
    return res;
  };

  const params = new URL(request.url).searchParams;
  if (params.get('error')) return back(params.get('error') === 'access_denied' ? 'denied' : 'failed');

  const state = params.get('state') ?? '';
  const expected = (await cookies()).get('google_oauth_state')?.value ?? '';
  if (!state || state.length !== expected.length || !timingSafeEqual(Buffer.from(state), Buffer.from(expected))) {
    return back('expired');
  }
  const code = params.get('code');
  if (!code) return back('failed');

  try {
    const t = await exchangeCode(code, `${origin}/api/google/callback`);
    if (!t.email || !t.email.endsWith('@cravinjc.com')) return back('wrong_domain');
    if (!t.refreshToken) return back('no_refresh');
    // Calendar access is required. Gmail (email intake) is optional: without it
    // the Settings page asks to connect again before intake can be turned on.
    if (!t.scopes.includes(CALENDAR_SCOPE)) return back('missing_scope');

    const { error } = await createAdminClient()
      .from('google_connections')
      .upsert({
        id: GOOGLE_CONNECTION_ID,
        account_email: t.email,
        refresh_token_enc: encryptToken(t.refreshToken),
        scopes: t.scopes,
        calendar_id: 'primary',
        connected_by: ctx.user.id,
        connected_at: new Date().toISOString(),
        last_error: null,
        last_error_at: null,
      });
    if (error) {
      console.error('google callback: save failed:', error.message);
      return back('save_failed');
    }
    clearGoogleCache();
    await logCateringAudit(ctx.user, 'google_connect', 'catering_settings', GOOGLE_CONNECTION_ID, {
      account: t.email,
      scopes: t.scopes,
    });
    return back('connected');
  } catch (e) {
    console.error('google callback:', e instanceof Error ? e.message : e);
    return back('failed');
  }
}

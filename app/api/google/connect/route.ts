import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { requireOwner } from '@/lib/admin-auth';
import { authUrl, googleConfigured, googleOrigin } from '@/lib/google';

// Step 1 of connecting the catering@ Google account (Admins only): send the
// browser to Google's consent screen. Google returns to /api/google/callback.
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  await requireOwner();
  const origin = googleOrigin(request);
  if (!googleConfigured()) {
    return NextResponse.redirect(`${origin}/admin/catering/settings?google=not_configured`);
  }
  const state = randomBytes(24).toString('base64url');
  const res = NextResponse.redirect(authUrl(`${origin}/api/google/callback`, state));
  res.cookies.set('google_oauth_state', state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/google',
    maxAge: 600,
  });
  return res;
}

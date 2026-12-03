import Link from 'next/link';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { SignOutButton } from '@/components/admin/SignOutButton';
import { canUseCatering, canUseHr, roleLabel } from '@/lib/roles';
import { countNeedsReply } from '@/lib/catering-server';

export default async function AdminHome() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect('/admin/login');

  // A user may always read their own profile (RLS: profiles_select_own).
  const { data: profile } = await supabase
    .from('profiles')
    .select('full_name, role, is_active')
    .eq('id', user.id)
    .single();

  // Signed in but not yet activated by an owner.
  if (!profile || !profile.is_active) {
    return (
      <main className="admin-wrap">
        <div className="admin-pending">
          <h1>Access pending</h1>
          <p>
            You&apos;re signed in as <strong>{user.email}</strong>, but your account
            isn&apos;t active yet. An owner needs to grant you access before you can
            use the admin.
          </p>
          <SignOutButton />
        </div>
      </main>
    );
  }

  const hr = canUseHr(profile.role);
  const catering = canUseCatering(profile.role);

  // Badge counts. A failed query just means no badge.
  const [applicantsRes, needsReply] = await Promise.all([
    hr
      ? supabase
          .from('job_applications')
          .select('id', { count: 'exact', head: true })
          .is('viewed_at', null)
          .is('staff_id', null)
      : Promise.resolve({ count: 0 }),
    catering ? countNeedsReply(supabase).catch(() => 0) : Promise.resolve(0),
  ]);
  const newApplicants = applicantsRes.count;

  return (
    <main className="admin-wrap">
      <header className="admin-header">
        <div>
          <h1>Cravin Admin</h1>
          <p className="admin-user">
            {profile.full_name || user.email} ·{' '}
            <span className="admin-role">{roleLabel(profile.role)}</span>
          </p>
        </div>
        {/* Help lives in the header, apart from the section cards, so it reads as a guide rather than a dashboard area. */}
        <div className="admin-header-actions">
          <Link href="/admin/guide" className="admin-help-link">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10" />
              <path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
            Getting Started guide
          </Link>
          <ThemeToggle />
          <SignOutButton />
        </div>
      </header>

      <div className="admin-cards">
        {catering && (
          <Link href="/admin/catering" className="admin-card admin-card-link">
            <h2>
              Catering →
              {needsReply ? <span className="admin-card-count urgent">{needsReply} need a reply</span> : null}
            </h2>
            <p>Every catering request from the website, by stage. Reply, quote, confirm and track booked revenue.</p>
          </Link>
        )}
        {hr && (
          <>
            <Link href="/admin/postings" className="admin-card admin-card-link">
              <h2>Job Postings →</h2>
              <p>Create and manage location-specific openings that publish straight to the public careers page.</p>
            </Link>
            <Link href="/admin/applicants" className="admin-card admin-card-link">
              <h2>
                Applicants →
                {newApplicants ? <span className="admin-card-count">{newApplicants} new</span> : null}
              </h2>
              <p>Everyone who applies on the careers page. Read resumes, keep notes, and hire straight into Staff.</p>
            </Link>
            <Link href="/admin/staff" className="admin-card admin-card-link">
              <h2>Staff →</h2>
              <p>Team profiles and secure documents — I-9s, offer letters and certifications in private storage.</p>
            </Link>
          </>
        )}
        {profile.role === 'owner' && (
          <Link href="/admin/team" className="admin-card admin-card-link">
            <h2>Team Access →</h2>
            <p>Invite people, and activate, revoke, or change their access at any time.</p>
          </Link>
        )}
      </div>
    </main>
  );
}

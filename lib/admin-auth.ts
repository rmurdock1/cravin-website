import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { canUseCatering, canUseHr } from '@/lib/roles';

/** Guard for any admin page: requires a signed-in, ACTIVE profile of any role.
 *  Inactive or missing profiles are sent to /admin (which shows the "pending"
 *  screen); unauthenticated users go to the login. */
export async function requireStaff() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/admin/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('full_name, role, is_active')
    .eq('id', user.id)
    .single();

  if (!profile || !profile.is_active) redirect('/admin');

  return { supabase, user, profile };
}

/** Guard for HR pages (postings, applicants, staff): owner or HR manager.
 *  Catering managers are sent back to /admin. RLS enforces the same split. */
export async function requireActiveStaff() {
  const ctx = await requireStaff();
  if (!canUseHr(ctx.profile.role)) redirect('/admin');
  return ctx;
}

/** Guard for catering pages: owner or catering manager. */
export async function requireCateringStaff() {
  const ctx = await requireStaff();
  if (!canUseCatering(ctx.profile.role)) redirect('/admin');
  return ctx;
}

/** Guard for owner-only pages (team access). Non-owners are sent to /admin. */
export async function requireOwner() {
  const ctx = await requireStaff();
  if (ctx.profile.role !== 'owner') redirect('/admin');
  return ctx;
}

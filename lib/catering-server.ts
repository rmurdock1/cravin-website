import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';
import { addDays, nyParts, type Closure } from '@/lib/business-days';
import { parseSettings, needsReply, type CateringSettings, type Stage } from '@/lib/catering';

// Server-only helpers shared by the catering admin pages and actions.

/** Settings and closures (from 60 days ago on) that the badge rules need. */
export async function loadCateringRules(
  supabase: SupabaseClient
): Promise<{ settings: CateringSettings; closures: Closure[] }> {
  const from = addDays(nyParts(new Date()).ymd, -60);
  const [settings, closures] = await Promise.all([
    supabase.from('catering_settings').select('key, value'),
    supabase.from('business_closures').select('location, date, reason').gte('date', from),
  ]);
  return {
    settings: parseSettings(settings.data),
    closures: (closures.data ?? []) as Closure[],
  };
}

/** How many leads need a reply now (for the admin home card). */
export async function countNeedsReply(supabase: SupabaseClient): Promise<number> {
  const [{ data }, rules] = await Promise.all([
    supabase.from('catering_leads').select('stage, location, event_date, created_at, not_verified').eq('stage', 'new').eq('not_verified', false),
    loadCateringRules(supabase),
  ]);
  const now = new Date();
  return (data ?? []).filter((l) =>
    needsReply(l as { stage: Stage; location: string | null; event_date: string | null; created_at: string; not_verified: boolean }, now, rules.settings, rules.closures)
  ).length;
}

export interface StaffMember {
  id: string;
  name: string;
}

/** Active people with catering access, for the assignee picker and timeline
 *  names. Catering managers can't read other profiles under RLS, so this uses
 *  the service role and returns only id and display name. Call it only after
 *  requireCateringStaff(). */
export async function listCateringStaff(): Promise<StaffMember[]> {
  const admin = createAdminClient();
  const { data } = await admin
    .from('profiles')
    .select('id, full_name, email, role, is_active')
    .in('role', ['owner', 'catering_manager'])
    .eq('is_active', true)
    .order('full_name');
  return (data ?? []).map((p) => ({ id: p.id, name: p.full_name || p.email }));
}

/** Audit writes go through the service role: `authenticated` has SELECT-only
 *  on audit_log so the trail can't be edited by the app's own session. */
export async function logCateringAudit(
  actor: { id: string; email?: string },
  action: string,
  entity: 'catering_lead' | 'catering_customer' | 'catering_settings' | 'business_closure' | 'catering_email',
  entityId: string,
  metadata: Record<string, unknown> = {}
) {
  const admin = createAdminClient();
  await admin.from('audit_log').insert({
    actor_id: actor.id,
    actor_email: actor.email ?? null,
    action,
    entity,
    entity_id: entityId,
    metadata,
  });
}

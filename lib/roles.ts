// Admin roles. Matches the public.user_role enum and the private.is_*_staff()
// helpers in migration 0010: HR is owner + hr_manager, catering is owner +
// catering_manager. Pages check these; RLS enforces the same split.

export const ROLES = [
  { value: 'hr_manager', label: 'HR Manager' },
  { value: 'catering_manager', label: 'Catering Manager' },
  { value: 'owner', label: 'Admin' },
] as const;
export type Role = (typeof ROLES)[number]['value'];

export const asRole = (v: unknown): Role =>
  ROLES.find((r) => r.value === String(v))?.value ?? 'hr_manager';

export const roleLabel = (role: string) => ROLES.find((r) => r.value === role)?.label ?? 'HR Manager';

export const canUseHr = (role: string) => role === 'owner' || role === 'hr_manager';
export const canUseCatering = (role: string) => role === 'owner' || role === 'catering_manager';

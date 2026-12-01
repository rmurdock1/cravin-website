import { requireCateringStaff } from '@/lib/admin-auth';
import { AdminBreadcrumb } from '@/components/admin/AdminBreadcrumb';
import { CateringNav } from '../CateringNav';
import { NewLeadForm } from '../LeadControls';

export const dynamic = 'force-dynamic';

export default async function NewLeadPage() {
  const { profile } = await requireCateringStaff();
  return (
    <main className="admin-wrap catering-wrap">
      <AdminBreadcrumb
        trail={[
          { label: 'Admin', href: '/admin' },
          { label: 'Catering', href: '/admin/catering' },
          { label: 'Add lead' },
        ]}
      />
      <h1>Add a lead</h1>
      <p className="admin-hint">
        For catering that came in by phone, in person, by email or through EZCater, so every order is
        counted in one place. Website requests are added automatically.
      </p>
      <CateringNav active="new" isOwner={profile.role === 'owner'} />
      <NewLeadForm />
    </main>
  );
}

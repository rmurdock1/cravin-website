import Link from 'next/link';

/** Section tabs shared by the catering admin pages. Settings shows for owners only. */
export function CateringNav({
  active,
  isOwner = false,
}: {
  active: 'leads' | 'customers' | 'new' | 'settings';
  isOwner?: boolean;
}) {
  const tabs = [
    { key: 'leads', href: '/admin/catering', label: 'Leads' },
    { key: 'customers', href: '/admin/catering/customers', label: 'Customers' },
    { key: 'new', href: '/admin/catering/new', label: '+ Add lead' },
    ...(isOwner ? [{ key: 'settings', href: '/admin/catering/settings', label: 'Settings' }] : []),
  ];
  return (
    <div className="catering-tabs" role="navigation" aria-label="Catering">
      {tabs.map((t) => (
        <Link key={t.key} href={t.href} className={t.key === active ? 'active' : undefined} aria-current={t.key === active ? 'page' : undefined}>
          {t.label}
        </Link>
      ))}
    </div>
  );
}

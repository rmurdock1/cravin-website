import type { Metadata } from 'next';
import { pageOpenGraph } from '@/lib/seo';
import { CareersPageClient } from '@/components/careers/CareersPageClient';
import { getActiveJobListings } from '@/lib/job-postings';

export const metadata: Metadata = {
  title: 'Careers',
  description:
    'Join the Cravin Jamaican Cuisine team. We\'re hiring line cooks, cashiers, catering assistants, and delivery drivers across our Westchester County locations.',
  alternates: { canonical: '/careers' },
  openGraph: pageOpenGraph({ url: '/careers' }),
};

// Always reflect the current postings (avoids stale build-cache / ISR snapshots
// after deploys). It's a tiny indexed query on a low-traffic page.
export const dynamic = 'force-dynamic';

export default async function CareersPage() {
  const jobListings = await getActiveJobListings();
  return (
    <main>
      <CareersPageClient jobListings={jobListings} />
    </main>
  );
}

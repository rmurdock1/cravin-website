import type { Metadata } from 'next';
import { ReviewCta } from '@/components/reviews/ReviewCta';
import { pageOpenGraph } from '@/lib/seo';

// cravinjc.com/review: a short, printable address for asking guests for a
// Google review (QR codes on receipts, table cards, catering follow-ups, texts).
// It lists the three stores and each button opens that store's own Google
// review dialog. Kept out of search and the sitemap: it's a utility page.
export const metadata: Metadata = {
  title: 'Leave a Google Review',
  description: 'Tell Google about your visit to Cravin Jamaican Cuisine in Mount Vernon, White Plains, or Ossining.',
  alternates: { canonical: '/review' },
  robots: { index: false, follow: true },
  openGraph: pageOpenGraph({ url: '/review' }),
};

export default function ReviewPage() {
  return (
    <main>
      <section className="page-hero" id="main-content">
        <div className="container">
          <h1>Thanks for eating with us</h1>
          <p className="page-hero-subtitle">Pick the Cravin you visited and leave a quick Google review.</p>
        </div>
      </section>
      <section className="review-page">
        <div className="container container-narrow">
          <ReviewCta />
        </div>
      </section>
    </main>
  );
}

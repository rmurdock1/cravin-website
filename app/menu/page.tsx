import type { Metadata } from 'next';
import { pageOpenGraph } from '@/lib/seo';
import { MenuTabs } from '@/components/menu/MenuTabs';
import { MenuViewTracker } from '@/components/analytics/MenuViewTracker';
import { getMenuJsonLd } from '@/lib/json-ld';
import { GoogleReviews } from '@/components/reviews/GoogleReviews';

export const metadata: Metadata = {
  title: 'Menu',
  description: 'Explore the full menu at Cravin Jamaican Cuisine. Breakfast, lunch, dinner, sides and beverages. Jerk chicken, oxtail, ackee & saltfish, curry goat and more.',
  alternates: { canonical: '/menu' },
  openGraph: pageOpenGraph({
    title: 'Menu | Cravin Jamaican Cuisine',
    description: 'The full Cravin menu — jerk chicken, oxtail, curry goat, ackee & saltfish, patties, sorrel and more, with real prices across all 46 items.',
    url: '/menu',
  }),
};

export default function MenuPage() {
  const jsonLd = getMenuJsonLd();

  return (
    <main>
      <MenuViewTracker />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      {/* PAGE HERO */}
      <section className="page-hero" id="main-content">
        <div className="container">
          <h1>Our Menu</h1>
          <p className="page-hero-subtitle">Authentic Jamaican dishes made fresh daily with traditional recipes and bold Caribbean flavors.</p>
        </div>
      </section>

      {/* MENU */}
      <section className="menu-section">
        <div className="container">
          <MenuTabs />
          <div className="menu-note">
            <p>Prices subject to change. Please inform us of any allergies. Not all natural juices available daily.</p>
          </div>
        </div>
      </section>

      {/* Google reviews (one per store) for visitors who land straight on the
          menu, e.g. from a Google profile's menu link. */}
      <GoogleReviews short />
    </main>
  );
}

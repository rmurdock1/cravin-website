import Link from 'next/link';
import type { Location } from '@/lib/site-data';
import { googleReviewLinks, type ReviewLocationId } from '@/lib/reviews-data';

type Tile = 'directions' | 'catering' | 'review' | 'details' | 'menu';

// One place for a store's call-to-actions, used on /locations and the town
// pages. Two tiers so the page doesn't read as a wall of equal buttons:
//   1. Order: "Call to Order" and "Order Delivery" as full buttons (the two
//      actions that make a sale, and GA4 key events call_click / order_click).
//   2. Everything else as a grid of small icon tiles: 2 across on phones,
//      4 across on wider screens.
// Every href is unchanged from the old buttons, so the global
// AnalyticsProvider still fires call_click / order_click / directions_click,
// and the catering link keeps the proven ?location=<Town> parameter.
export function LocationActions({
  loc,
  tiles = ['directions', 'catering', 'review', 'details'],
}: {
  loc: Location;
  tiles?: Tile[];
}) {
  const review = googleReviewLinks[loc.id as ReviewLocationId];

  return (
    <div className="loc-actions">
      <div className="loc-actions-primary">
        <a href={`tel:${loc.phone}`} className="btn btn-warm" aria-label={`Call ${loc.shortName} at ${loc.phoneFormatted} to order`}>
          <PhoneIcon /> Call to Order
        </a>
        {loc.ordering.ubereats && (
          <a href={loc.ordering.ubereats} className="btn btn-outline-warm" target="_blank" rel="noopener noreferrer" aria-label={`Order ${loc.shortName} delivery on Uber Eats (opens in new tab)`}>
            Order Delivery
          </a>
        )}
      </div>
      <ul className="loc-actions-tiles">
        {tiles.map((t) => {
          if (t === 'directions')
            return (
              <li key={t}>
                <a href={loc.googleMapsUrl} className="loc-tile" target="_blank" rel="noopener noreferrer" aria-label={`Get directions to ${loc.shortName}`}>
                  <PinIcon /> <span>Directions</span>
                </a>
              </li>
            );
          if (t === 'catering')
            return (
              <li key={t}>
                <Link href={`/catering?location=${encodeURIComponent(loc.shortName)}`} className="loc-tile" aria-label={`Get a catering quote from Cravin ${loc.shortName}`}>
                  <TrayIcon /> <span>Catering Quote</span>
                </Link>
              </li>
            );
          if (t === 'review' && review)
            return (
              <li key={t}>
                <a href={review.reviewUrl} className="loc-tile loc-tile-review" target="_blank" rel="noopener noreferrer" aria-label={`Leave a Google review for Cravin ${loc.shortName} (opens in a new tab)`}>
                  <StarIcon /> <span>Leave a Review</span>
                </a>
              </li>
            );
          if (t === 'details')
            return (
              <li key={t}>
                <Link href={`/${loc.id}`} className="loc-tile" aria-label={`More about our ${loc.shortName} location`}>
                  <StoreIcon /> <span>Store Page</span>
                </Link>
              </li>
            );
          if (t === 'menu')
            return (
              <li key={t}>
                <Link href="/menu" className="loc-tile">
                  <MenuIcon /> <span>View Menu</span>
                </Link>
              </li>
            );
          return null;
        })}
      </ul>
    </div>
  );
}

const svg = {
  width: 20,
  height: 20,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};
const PhoneIcon = () => (
  <svg {...svg} width={16} height={16}><path d="M22 16.9v3a2 2 0 01-2.2 2 19.8 19.8 0 01-8.6-3.1 19.5 19.5 0 01-6-6A19.8 19.8 0 012.1 4.2 2 2 0 014.1 2h3a2 2 0 012 1.7c.1.9.4 1.8.7 2.7a2 2 0 01-.5 2.1L8.1 9.8a16 16 0 006 6l1.3-1.3a2 2 0 012.1-.4c.9.3 1.8.6 2.7.7a2 2 0 011.7 2z" /></svg>
);
const PinIcon = () => (
  <svg {...svg}><path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0118 0z" /><circle cx="12" cy="10" r="3" /></svg>
);
const TrayIcon = () => (
  <svg {...svg}><path d="M3 18h18" /><path d="M5 18a7 7 0 0114 0" /><path d="M12 8V6" /><path d="M10 6h4" /></svg>
);
const StarIcon = () => (
  <svg {...svg}><path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z" /></svg>
);
const StoreIcon = () => (
  <svg {...svg}><path d="M3 9l1.5-5h15L21 9" /><path d="M4 9v11h16V9" /><path d="M9 20v-6h6v6" /></svg>
);
const MenuIcon = () => (
  <svg {...svg}><path d="M4 6h16M4 12h16M4 18h10" /></svg>
);

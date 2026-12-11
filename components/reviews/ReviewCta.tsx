import { locations } from '@/lib/site-data';
import { googleReviewLinks, type ReviewLocationId } from '@/lib/reviews-data';

// "Leave us a Google review" call-to-action. Each button opens Google's own
// write-a-review dialog for that store (the official g.page links), so the
// guest lands on the star picker with nothing to search for.
//
// Google policy: ask everyone the same way, never offer anything in return,
// and never ask only happy guests. Keep this copy neutral.
export function ReviewCta({
  locationId,
  compact = false,
}: {
  /** Show one store's button only (town pages). Omit for all three. */
  locationId?: ReviewLocationId;
  compact?: boolean;
}) {
  const stores = locations.filter(
    (l) => l.id in googleReviewLinks && (!locationId || l.id === locationId)
  );
  const single = stores.length === 1 ? stores[0] : null;

  return (
    <div className={`review-cta${compact ? ' review-cta-compact' : ''}`}>
      <div className="review-cta-copy">
        <div className="review-cta-stars" aria-hidden="true">&#9733;&#9733;&#9733;&#9733;&#9733;</div>
        <h3 className="review-cta-title">
          {single ? `Eaten at Cravin ${single.shortName}?` : 'Eaten at Cravin lately?'}
        </h3>
        <p className="review-cta-text">
          Leave us a Google review. It takes 30 seconds and helps your neighbors find real
          Jamaican food in Westchester.
        </p>
      </div>
      <div className="review-cta-actions">
        {stores.map((loc) => (
          <a
            key={loc.id}
            href={googleReviewLinks[loc.id as ReviewLocationId].reviewUrl}
            className="btn btn-warm review-cta-btn"
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Leave a Google review for Cravin ${loc.shortName} (opens in a new tab)`}
          >
            <GoogleG />
            {single ? 'Write a Google review' : loc.shortName}
          </a>
        ))}
      </div>
    </div>
  );
}

function GoogleG() {
  return (
    <svg className="review-cta-g" width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

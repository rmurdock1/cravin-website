import { locations } from '@/lib/site-data';
import { googleReviewLinks, googleReviews, type GoogleReview } from '@/lib/reviews-data';
import { ReviewCta } from '@/components/reviews/ReviewCta';

const townName = (id: string) => locations.find((l) => l.id === id)?.shortName ?? id;

/** First review from each store, in list order (for the short variant). */
function onePerStore(list: GoogleReview[]): GoogleReview[] {
  const seen = new Set<string>();
  return list.filter((r) => (seen.has(r.locationId) ? false : (seen.add(r.locationId), true)));
}

// Brand-wide Google reviews. Same card treatment as the Catering page's
// "Trusted for Events Big & Small" section (.testimonials), mixing reviews from
// all three stores, followed by the "Leave a review" call-to-action.
// Server-rendered so the quotes are in the HTML that Google and graders read.
// Used on the homepage (all six) and the Menu page (`short`: one per store).
export function GoogleReviews({ short = false }: { short?: boolean }) {
  const reviews = short ? onePerStore(googleReviews) : googleReviews;
  const headingId = short ? 'menu-reviews-heading' : 'home-reviews-heading';

  return (
    <section className="testimonials home-reviews" aria-labelledby={headingId}>
      <div className="container">
        <div className="home-reviews-header">
          <span className="section-label">What Our Guests Say</span>
          <h2 id={headingId} className="section-title">Loved Across Westchester</h2>
          <p className="section-subtitle">
            Real 5-star Google reviews from guests at our Mount Vernon, White Plains, and Ossining
            kitchens &mdash; 900+ reviews and counting.
          </p>
        </div>
        <div className="testimonials-grid">
          {reviews.map((r) => (
            <figure key={`${r.locationId}-${r.author}`} className="testimonial-card">
              <span className="testimonial-tag">{r.tag}</span>
              <div className="testimonial-stars" role="img" aria-label="5 out of 5 stars">
                &#9733;&#9733;&#9733;&#9733;&#9733;
              </div>
              <blockquote className="testimonial-text">&ldquo;{r.text}&rdquo;</blockquote>
              <figcaption>
                <div className="testimonial-author">{r.author}</div>
                <div className="testimonial-event">Cravin {townName(r.locationId)} &middot; Google review</div>
              </figcaption>
            </figure>
          ))}
        </div>
        <p className="home-reviews-swipe-hint" aria-hidden="true">Swipe for more reviews &rarr;</p>
        <p className="home-reviews-read">
          Read all our reviews on Google:{' '}
          {locations
            .filter((l) => l.id in googleReviewLinks)
            .map((loc, i, arr) => (
              <span key={loc.id}>
                <a
                  href={googleReviewLinks[loc.id as keyof typeof googleReviewLinks].readUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Read Google reviews for Cravin ${loc.shortName} (opens in a new tab)`}
                >
                  {loc.shortName}
                </a>
                {i < arr.length - 1 ? ' · ' : ''}
              </span>
            ))}
        </p>
        <ReviewCta />
      </div>
    </section>
  );
}

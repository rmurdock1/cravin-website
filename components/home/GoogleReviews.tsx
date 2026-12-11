import { locations } from '@/lib/site-data';
import { googleReviewLinks, googleReviews } from '@/lib/reviews-data';

const townName = (id: string) => locations.find((l) => l.id === id)?.shortName ?? id;

// Brand-wide Google reviews for the homepage. Same card treatment as the
// Catering page's "Trusted for Events Big & Small" section (.testimonials),
// mixing reviews from all three stores. Server-rendered so the quotes are in
// the HTML that Google and site graders read.
export function GoogleReviews() {
  return (
    <section className="testimonials home-reviews" aria-labelledby="home-reviews-heading">
      <div className="container">
        <div className="home-reviews-header">
          <span className="section-label">What Our Guests Say</span>
          <h2 id="home-reviews-heading" className="section-title">Loved Across Westchester</h2>
          <p className="section-subtitle">
            Real 5-star Google reviews from guests at our Mount Vernon, White Plains, and Ossining
            kitchens &mdash; 900+ reviews and counting.
          </p>
        </div>
        <div className="testimonials-grid">
          {googleReviews.map((r) => (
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
        <div className="home-reviews-links">
          <p className="home-reviews-links-label">Read more Google reviews:</p>
          <ul>
            {locations.map((loc) => {
              const links = googleReviewLinks[loc.id as keyof typeof googleReviewLinks];
              if (!links) return null;
              return (
                <li key={loc.id}>
                  <a href={links.readUrl} target="_blank" rel="noopener noreferrer" aria-label={`Read Google reviews for Cravin ${loc.shortName} (opens in a new tab)`}>
                    {loc.shortName}
                  </a>
                  <span aria-hidden="true"> &middot; </span>
                  <a href={links.reviewUrl} target="_blank" rel="noopener noreferrer" aria-label={`Leave a Google review for Cravin ${loc.shortName} (opens in a new tab)`}>
                    Leave a review
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </section>
  );
}

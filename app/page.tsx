import type { Metadata } from 'next';
import { pageOpenGraph } from '@/lib/seo';
import Image from 'next/image';
import Link from 'next/link';
import { comingSoonLocations, locations, brand } from '@/lib/site-data';
import { photos, storefrontPhotos } from '@/lib/images';
import { getRestaurantJsonLd, getFaqJsonLd } from '@/lib/json-ld';
import { homeFaqs } from '@/lib/faq-data';
import { FaqSection } from '@/components/layout/FaqSection';
import { GoogleReviews } from '@/components/reviews/GoogleReviews';
import { LocationWelcome } from '@/components/home/LocationWelcome';

export const metadata: Metadata = {
  // Absolute title (bypasses the "| Cravin…" template). Leads with the brand
  // name so it matches the Google Business Profile names ("Cravin Jamaican
  // Cuisine Mount Vernon" etc.), then the keyword and all three service areas.
  // Owner.com's grader (Dec 2026) flagged the old title, "Jamaican Restaurant
  // in Westchester, NY | Cravin…", for not matching Google.
  title: { absolute: 'Cravin Jamaican Cuisine | Jamaican Food in Mount Vernon, White Plains & Ossining, NY' },
  description:
    'Authentic Jamaican food in Westchester County, NY — jerk chicken, oxtail, and curry goat for takeout, Uber Eats delivery, and catering. Three locations in Ossining, White Plains, and Mount Vernon.',
  alternates: { canonical: '/' },
  openGraph: pageOpenGraph({
    url: '/',
    title: 'Cravin Jamaican Cuisine | Jamaican Food in Westchester, NY',
    description:
      'Jerk chicken, oxtail, and curry goat from scratch since 2015. Takeout, delivery, and catering from our Mount Vernon, White Plains, and Ossining kitchens.',
  }),
};

export default function HomePage() {
  const jsonLd = getRestaurantJsonLd();
  const faqJsonLd = getFaqJsonLd(homeFaqs);

  return (
    <main>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      {/* HERO */}
      <section className="hero" id="main-content">
        <div className="hero-bg">
          {/* Blur placeholder paints instantly, so the hero never shows bare dark
              background. Quality 60 is invisible under the dark gradient. */}
          <Image src={photos.foodSpread} alt="Authentic Jamaican food spread featuring jerk chicken, rice and peas, and plantain" fill sizes="100vw" priority fetchPriority="high" quality={60} placeholder="blur" style={{ objectFit: 'cover' }} />
        </div>
        <div className="container">
          <div className="hero-content">
            {/* Service area in the H1 (Owner.com grader, Dec 2026): tells Google
                and visitors which towns we serve. */}
            <h1>
              Authentic Jamaican Cuisine{' '}
              <span className="hero-h1-area">in Mount Vernon, White Plains &amp; Ossining, NY</span>
            </h1>
            <p className="hero-subtitle">
              Family-owned since 2015, serving Westchester County from three locations.
              Every dish made from scratch with the finest ingredients &mdash; delivering
              a real taste of Jamaica, with heart and hospitality.
            </p>
            <div className="hero-actions">
              <Link href="/catering" className="btn btn-warm">Plan Your Event &rarr;</Link>
              <Link href="/order" className="btn btn-outline-warm">Order Online</Link>
              <Link href="/menu" className="btn btn-outline-green">View Menu</Link>
            </div>
            <div className="hero-stats">
              <div className="hero-stat">
                <h3>500+</h3>
                <p>Events Catered Since 2015</p>
              </div>
              <div className="hero-stat">
                <h3>3</h3>
                <p>Westchester Locations</p>
              </div>
              <div className="hero-stat">
                <h3>4.9&#9733;</h3>
                <p>Catering Rating on ezCater</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* GBP-arrival location block (renders only when ?utm_content matches a
          location; homepage is unchanged for everyone else). Placed after the
          hero so the hero's order/menu CTAs are never pushed down. */}
      <LocationWelcome />

      {/* FEATURED DISHES */}
      <section className="featured" id="menu-preview">
        <div className="container">
          <div className="featured-header">
            <div>
              <span className="section-label">Our Menu</span>
              <h2 className="section-title">What We&apos;re Known For</h2>
              <p className="section-subtitle">The dishes our customers order again and again.</p>
            </div>
            <Link href="/menu" className="btn btn-outline-green">Full Menu &rarr;</Link>
          </div>
          <div className="featured-grid">
            <div className="featured-card featured-card-hero">
              <div className="featured-img">
                <Image src={photos.jerkChickenCombo} alt="Jerk Chicken plate with rice and peas and fried plantain" width={600} height={400} placeholder="blur" />
                <span className="featured-tag">Most Popular</span>
              </div>
              <div className="featured-info">
                <h3>Jerk Chicken</h3>
                <p>Slow-marinated overnight, grilled over pimento wood with our signature scotch bonnet jerk sauce. Served with rice &amp; peas and fried plantain.</p>
                <div className="featured-footer">
                  <span className="featured-price">$15.99</span>
                  <Link href="/order" className="featured-order">Order Now &rarr;</Link>
                </div>
              </div>
            </div>
            <div className="featured-card">
              <div className="featured-img">
                <Image src={photos.oxtailCombo} alt="Oxtail Stew in rich savory gravy" width={400} height={300} placeholder="blur" />
                <span className="featured-tag featured-tag-green">Chef&apos;s Pick</span>
              </div>
              <div className="featured-info">
                <h3>Oxtail Stew</h3>
                <p>Fall-off-the-bone tender in a rich, savory gravy with butter beans.</p>
                <div className="featured-footer">
                  <span className="featured-price">$19.99</span>
                  <Link href="/order" className="featured-order">Order Now &rarr;</Link>
                </div>
              </div>
            </div>
            <div className="featured-card">
              <div className="featured-img">
                <Image src={photos.ackeeSaltfish} alt="Callaloo and Salt Fish with fried plantain" width={400} height={300} placeholder="blur" />
              </div>
              <div className="featured-info">
                <h3>Callaloo &amp; Salt Fish</h3>
                <p>Saut&eacute;ed callaloo greens with flaked saltfish, peppers &amp; sweet plantain.</p>
                <div className="featured-footer">
                  <span className="featured-price">$14.25</span>
                  <Link href="/order" className="featured-order">Order Now &rarr;</Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* STORY */}
      <section className="story">
        <div className="story-bg" aria-hidden="true">
          <Image src={photos.jerkChickenClose} alt="" fill sizes="100vw" quality={50} placeholder="blur" />
        </div>
        <div className="container">
          <div className="story-content">
            <span className="section-label">Our Story</span>
            <h2>From Our Family Kitchen to Yours</h2>
            <p>
              Peter Murdock opened Cravin in Ossining in 2015 with one goal: cook
              real Jamaican food the way his family made it back home. A decade later,
              that same kitchen has grown into three locations across Westchester,
              each one still cooking from scratch, every single day. Awarded the
              Business Excellence Award by Westchester County in 2025.
            </p>
            <div className="story-values">
              <div className="story-value">
                <h4>3</h4>
                <p>Locations</p>
              </div>
              <div className="story-value story-value-green">
                <h4>Since 2015</h4>
                <p>Serving NY</p>
              </div>
              <div className="story-value">
                <h4>500+</h4>
                <p>Events Catered Since 2015</p>
              </div>
            </div>
            <Link href="/about" className="btn btn-warm">Our Story</Link>
          </div>
        </div>
      </section>

      {/* GOOGLE REVIEWS — brand-wide 5-star reviews from all three stores
          (replaced the single TikTok quote, Dec 2026). */}
      <GoogleReviews />

      {/* LOCATIONS */}
      <section className="locations">
        <div className="container">
          <div className="locations-header">
            <span className="section-label section-label-green">Visit Us</span>
            <h2 className="section-title">Our Locations</h2>
            <p className="section-subtitle">Three locations across Westchester County, all open six days a week.</p>
          </div>
          <div className="locations-grid">
            {locations.map((loc) => (
              <div key={loc.id} className="location-card">
                <div className="location-map">
                  <Image src={storefrontPhotos[loc.id]} alt={`Cravin Jamaican Cuisine ${loc.shortName} storefront`} width={400} height={250} placeholder="blur" />
                </div>
                <div className="location-info">
                  <h3>{loc.shortName}</h3>
                  <div className="location-detail">
                    <span className="icon" aria-hidden="true">&#128205;</span>
                    <a href={loc.googleMapsUrl} target="_blank" rel="noopener noreferrer" aria-label={`Directions to ${loc.fullAddress} (opens Google Maps in a new tab)`}>{loc.fullAddress}</a>
                  </div>
                  <div className="location-detail">
                    <span className="icon" aria-hidden="true">&#128222;</span>
                    <a href={`tel:${loc.phone}`}>{loc.phoneFormatted}</a>
                  </div>
                  <div className="location-detail">
                    <span className="icon" aria-hidden="true">&#128336;</span>
                    <span>{loc.hoursShort}</span>
                  </div>
                  <div className="location-actions">
                    <Link href="/order" className="btn btn-warm">Order</Link>
                    <Link href={`/${loc.id}`} className="btn btn-outline-green">Details</Link>
                  </div>
                  {/* Same prefilled-town catering link as the town pages: the
                      change behind November's catering jump (analytics report
                      2026-11, Objective 1). */}
                  <Link href={`/catering?location=${encodeURIComponent(loc.shortName)}`} className="location-catering-link">
                    Catering quote for {loc.shortName} &rarr;
                  </Link>
                </div>
              </div>
            ))}
            {/* Coming soon: a full-width card under the open stores, with no order or phone links. */}
            {comingSoonLocations.map((loc) => (
              <Link key={loc.id} href={`/locations#${loc.id}`} className="location-card location-card-soon">
                <span className="coming-soon-badge">Coming soon</span>
                <div className="location-card-soon-body">
                  <h3>Cravin {loc.shortName}</h3>
                  <p>{loc.area}. Opening date to be announced.</p>
                </div>
                <span className="location-card-soon-cta">
                  Learn more <span aria-hidden="true">&rarr;</span>
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* CATERING */}
      <section className="catering">
        <div className="container">
          <div className="catering-card">
            <div className="catering-img" role="img" aria-label="Jamaican catering spread">
              <Image src={photos.jerkChickenPlate} alt="" fill sizes="(max-width: 1024px) 100vw, 600px" placeholder="blur" />
            </div>
            <div className="catering-content">
              <span className="section-label">Catering</span>
              <h2>Bring Jamaica To Your Next Event</h2>
              <p>
                500+ events catered since 2015. Trusted by Amazon, the U.S. Army,
                and Coca-Cola. Corporate lunches, weddings, birthday parties.
                We bring the full Jamaican spread to you.
              </p>
              <div className="catering-list">
                <div className="catering-list-item">
                  <span className="dot" aria-hidden="true"></span> Corporate Events &amp; Office Lunches
                </div>
                <div className="catering-list-item">
                  <span className="dot" aria-hidden="true"></span> Weddings, Birthdays &amp; Memorials
                </div>
                <div className="catering-list-item">
                  <span className="dot" aria-hidden="true"></span> 10 to 500 Guests, Half or Full Pans
                </div>
                <div className="catering-list-item">
                  <span className="dot" aria-hidden="true"></span> Rated 4.9/5 on ezCater
                </div>
              </div>
              <Link href="/catering" className="btn btn-warm">Get a Quote &rarr;</Link>
            </div>
          </div>
        </div>
      </section>

      <FaqSection
        title="Common Questions"
        subtitle="Locations, hours, ordering, and catering."
        faqs={homeFaqs}
      />
    </main>
  );
}

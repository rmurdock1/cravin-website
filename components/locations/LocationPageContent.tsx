import Image from 'next/image';
import Link from 'next/link';
import { locations, type Location } from '@/lib/site-data';
import { storefrontPhotos } from '@/lib/images';
import { mapEmbeds } from '@/lib/location-embeds';
import { LocationActions } from '@/components/locations/LocationActions';

// Full standalone page for a single restaurant location. Restores the
// per-location landing pages (/ossining, /white-plains, /mount-vernon) that were
// consolidated into /locations during the August rebuild. CTAs fire the same
// GA4 events (call_click / order_click / directions_click) with location
// resolved from the href by the global AnalyticsProvider.
export function LocationPageContent({
  loc,
  tagline,
}: {
  loc: Location;
  tagline: string;
}) {
  const others = locations.filter((l) => l.id !== loc.id);

  return (
    <main>
      {/* HERO */}
      <section className="page-hero" id="main-content">
        <div className="container">
          <h1>Jamaican Food in {loc.shortName}, NY</h1>
          <p className="page-hero-subtitle">{tagline}</p>
        </div>
      </section>

      {/* DETAIL */}
      <section className="location-detail-section" id={loc.id}>
        <div className="container">
          <div className="location-detail-grid">
            <div className="location-detail-info">
              <h2>Cravin Jamaican Cuisine — {loc.shortName}</h2>
              <div className="location-detail-address">
                <p>{loc.fullAddress}</p>
                <p><a href={`tel:${loc.phone}`}>{loc.phoneFormatted}</a></p>
                <p><a href={`mailto:${loc.email}`}>{loc.email}</a></p>
              </div>
              <table className="hours-table">
                <thead>
                  <tr><th>Day</th><th>Hours</th></tr>
                </thead>
                <tbody>
                  {loc.hours.map((h) => (
                    <tr key={h.day}><td>{h.day}</td><td>{h.hours}</td></tr>
                  ))}
                </tbody>
              </table>
              {/* Order buttons + icon tiles. The catering quote stays in the
                  row below the map (the link behind November's catering
                  jump), so it isn't repeated here. */}
              <LocationActions loc={loc} tiles={['directions', 'review']} />
            </div>
            <div className="location-storefront-block">
              <Image
                src={storefrontPhotos[loc.id]}
                alt={`Cravin Jamaican Cuisine ${loc.shortName} storefront`}
                width={600}
                height={400}
                placeholder="blur"
                loading="eager"
              />
            </div>
          </div>
          <div className="location-map-embed location-map-full">
            <iframe
              src={mapEmbeds[loc.id]}
              width="100%"
              height="300"
              style={{ border: 0 }}
              allowFullScreen
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              title={`Map of Cravin Jamaican Cuisine ${loc.shortName} location`}
            />
          </div>

          {/* Internal links: menu / catering + sibling locations */}
          <div className="location-detail-actions" style={{ marginTop: 24 }}>
            <Link href="/menu" className="btn btn-outline-green">View Menu</Link>
            {/* Carry the location so the catering lead is attributed to this town */}
            <Link href={`/catering?location=${encodeURIComponent(loc.shortName)}`} className="btn btn-outline-warm">Catering Quote</Link>
          </div>
          <p style={{ marginTop: 20 }}>
            Our other Westchester locations:{' '}
            {others.map((o, i) => (
              <span key={o.id}>
                <Link href={`/${o.id}`}>{o.shortName}</Link>{i < others.length - 1 ? ' · ' : ''}
              </span>
            ))}
            {' · '}
            <Link href="/locations">All locations</Link>
          </p>
        </div>
      </section>
    </main>
  );
}

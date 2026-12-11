import type { Metadata } from 'next';
import { pageOpenGraph } from '@/lib/seo';
import Image from 'next/image';
import Link from 'next/link';
import { locations, brand } from '@/lib/site-data';
import { photos } from '@/lib/images';

export const metadata: Metadata = {
  title: 'Order Online',
  description: 'Order Cravin Jamaican Cuisine for pickup or delivery via Uber Eats. Three Westchester County locations in Ossining, White Plains, and Mount Vernon.',
  alternates: { canonical: '/order' },
  openGraph: pageOpenGraph({ url: '/order' }),
};

function PhoneIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" />
    </svg>
  );
}

export default function OrderPage() {
  return (
    <main>
      {/* PAGE HERO */}
      <section className="page-hero" id="main-content">
        <div className="container">
          <h1>Order Online</h1>
          <p>Calling ahead is fastest and supports us directly &mdash; or order delivery via Uber Eats.</p>
        </div>
      </section>

      {/* ORDER SECTION */}
      <section className="order-section">
        <div className="container">
          <div className="order-grid">
            {locations.map((loc) => (
              <div key={loc.id} className="order-card">
                <div className="order-card-header">
                  <h3>{loc.shortName}</h3>
                  <p>
                    <a href={loc.googleMapsUrl} target="_blank" rel="noopener noreferrer" aria-label={`Directions to ${loc.fullAddress} (opens Google Maps in a new tab)`}>{loc.fullAddress}</a>
                  </p>
                </div>
                <div className="order-card-body">
                  <a href={`tel:${loc.phone}`} className="order-platform order-platform-primary" aria-label={`Call ${loc.shortName} at ${loc.phoneFormatted} to order pickup`}>
                    <span className="platform-icon platform-icon-phone" aria-hidden="true">
                      <PhoneIcon />
                    </span>
                    <span className="platform-label">Call to Order &middot; Pickup</span>
                    <span className="platform-type">{loc.phoneFormatted} &middot; Recommended</span>
                  </a>
                  {loc.ordering.ubereats && (
                    <a href={loc.ordering.ubereats} className="order-platform" target="_blank" rel="noopener noreferrer" aria-label={`Order ${loc.shortName} delivery on Uber Eats (opens in new tab)`}>
                      <span className="platform-icon platform-icon-ubereats" aria-hidden="true">UE</span>
                      <span className="platform-label">Uber Eats</span>
                      <span className="platform-type">Delivery</span>
                    </a>
                  )}
                  {loc.ordering.ezcater && (
                    <a href={loc.ordering.ezcater} className="order-platform" target="_blank" rel="noopener noreferrer" aria-label={`Order ${loc.shortName} catering on EZCater (opens in new tab)`}>
                      <span className="platform-icon platform-icon-ezcater" aria-hidden="true">EZ</span>
                      <span className="platform-label">EZCater</span>
                      <span className="platform-type">Catering</span>
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CATERING */}
      <section className="catering" style={{ paddingTop: 40 }}>
        <div className="container">
          <div className="catering-card">
            <div className="catering-img" role="img" aria-label="Jamaican catering spread">
              <Image src={photos.jerkChickenPlate} alt="" fill sizes="(max-width: 1024px) 100vw, 600px" placeholder="blur" />
            </div>
            <div className="catering-content">
              <span className="section-label">Large Orders?</span>
              <h2>Catering for Any Event</h2>
              <p>Planning an event for 10+ guests? Our catering team will create a custom menu for your occasion.</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <Link href="/catering" className="btn btn-warm">Get a Catering Quote &rarr;</Link>
                <a href={brand.ezcaterUrl} className="btn btn-outline-green" target="_blank" rel="noopener noreferrer">Order via EZCater &rarr;</a>
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

import type { Metadata } from 'next';
import { pageOpenGraph } from '@/lib/seo';
import Image from 'next/image';
import Link from 'next/link';
import { brand, locations, socialLinks } from '@/lib/site-data';
import { storefrontPhotos } from '@/lib/images';
import { ContactForm } from '@/components/forms/ContactForm';

export const metadata: Metadata = {
  title: 'Contact Us',
  description: "Questions, feedback, or catering inquiries? Contact Cravin Jamaican Cuisine. Call, email, or send us a message.",
  alternates: { canonical: '/contact' },
  openGraph: pageOpenGraph({ url: '/contact' }),
};

export default function ContactPage() {
  return (
    <main>
      {/* PAGE HERO */}
      <section className="page-hero" id="main-content">
        <div className="container">
          <h1>Contact Us</h1>
          <p className="page-hero-subtitle">Questions, feedback, or catering inquiries? We&apos;d love to hear from you.</p>
        </div>
      </section>

      {/* CONTACT SECTION */}
      <section className="contact-section">
        <div className="container">
          <div className="contact-grid">

            {/* Contact Info */}
            <div className="contact-info">
              <h2>Get In Touch</h2>

              <div className="contact-method">
                <div className="contact-icon" aria-hidden="true">&#128222;</div>
                <h4>Phone</h4>
                <p>
                  Ossining: <a href={`tel:${locations[0].phone}`}>{locations[0].phoneFormatted}</a><br />
                  White Plains: <a href={`tel:${locations[1].phone}`}>{locations[1].phoneFormatted}</a><br />
                  Mount Vernon: <a href={`tel:${locations[2].phone}`}>{locations[2].phoneFormatted}</a><br />
                  Catering (call or text): <a href={`tel:${brand.cateringPhone}`}>{brand.cateringPhoneFormatted}</a>
                </p>
              </div>

              <div className="contact-method">
                <div className="contact-icon" aria-hidden="true">&#128231;</div>
                <h4>Email</h4>
                <p>
                  General: <a href="mailto:info@cravinjc.com">info@cravinjc.com</a><br />
                  Catering: <a href="mailto:catering@cravinjc.com">catering@cravinjc.com</a>
                </p>
              </div>

              <div className="contact-method">
                <div className="contact-icon" aria-hidden="true">&#128205;</div>
                <h4>Locations</h4>
                <p>
                  Ossining &middot; White Plains &middot; Mount Vernon<br />
                  <Link href="/locations">View all locations &amp; hours</Link>
                </p>
              </div>

              <div className="contact-social-section">
                <h4 className="contact-social-heading">Follow Us</h4>
                <div className="footer-social">
                  <a href={socialLinks.instagram} aria-label="Instagram" target="_blank" rel="noopener noreferrer">IG</a>
                  <a href={socialLinks.facebook} aria-label="Facebook" target="_blank" rel="noopener noreferrer">FB</a>
                  <a href={socialLinks.twitter} aria-label="Twitter" target="_blank" rel="noopener noreferrer">TW</a>
                </div>
              </div>
            </div>

            {/* Contact Form Card */}
            <div className="contact-form-card">
              <h3>Send Us a Message</h3>
              <ContactForm />
            </div>

          </div>
        </div>
      </section>

      {/* LOCATIONS */}
      <section className="locations">
        <div className="container">
          <div className="locations-header">
            <span className="section-label section-label-green">Visit Us</span>
            <h2 className="section-title">Our Locations</h2>
            <p className="section-subtitle">Three locations across New York, each serving the same authentic Jamaican flavors.</p>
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
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}

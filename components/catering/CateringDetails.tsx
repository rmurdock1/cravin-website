import type { ReactNode } from 'react';
import {
  CATERING_MIN_NOTICE_BUSINESS_DAYS,
  DELIVERY_MINIMUM,
  PAN_SIZES,
  cateringServiceAreas,
  formatDollars,
} from '@/lib/catering-policy';

// All catering terms live in lib/catering-policy.ts and show in two places:
//   - CateringQuickFacts: one slim strip above the menu, so the numbers you
//     need while picking pans are right there without pushing the menu down.
//   - CateringDetails: the single "Catering Details" section (facts + FAQ),
//     after the form, which the strip and the hero link to.

const minimumText = () =>
  DELIVERY_MINIMUM !== null
    ? `${formatDollars(DELIVERY_MINIMUM)} delivery minimum`
    : cateringServiceAreas.map((a) => `${a.name}: ${formatDollars(a.deliveryMinimum)}`).join(' · ');

export function CateringQuickFacts() {
  return (
    <div className="catering-quickfacts">
      <ul>
        <li><strong>Half pan</strong> feeds {PAN_SIZES.half.feeds}</li>
        <li><strong>Full pan</strong> feeds {PAN_SIZES.full.feeds}</li>
        <li><strong>{CATERING_MIN_NOTICE_BUSINESS_DAYS} business day</strong> notice</li>
        <li><strong>{minimumText()}</strong></li>
      </ul>
      <a href="#catering-details" className="catering-quickfacts-link">
        All details &amp; FAQ <span aria-hidden="true">&darr;</span>
      </a>
    </div>
  );
}

export function CateringDetails({ faq }: { faq: ReactNode }) {
  const areas = cateringServiceAreas.map((a) => a.name.replace(', NY', '')).join(' and ');
  const facts = [
    {
      label: 'Pan sizes',
      body: `Half pans feed ${PAN_SIZES.half.feeds} and full pans feed ${PAN_SIZES.full.feeds}. Prices for each dish are on the menu above.`,
    },
    {
      label: 'Guests',
      body: 'From 10 to 500. Custom menus for large events.',
    },
    {
      label: 'Notice',
      body: `At least ${CATERING_MIN_NOTICE_BUSINESS_DAYS} business day. For 100+ guests or holidays, a week ahead is best.`,
    },
    {
      label: 'Delivery',
      body:
        DELIVERY_MINIMUM !== null
          ? `${areas}. ${formatDollars(DELIVERY_MINIMUM)} minimum, before tax and delivery.`
          : cateringServiceAreas.map((a) => `${a.name}: ${formatDollars(a.deliveryMinimum)} minimum.`).join(' '),
    },
    {
      label: 'Pickup',
      body: 'No minimum. Ossining, White Plains or Mount Vernon.',
    },
  ];

  return (
    <section className="catering-details" id="catering-details" aria-labelledby="catering-details-heading">
      <div className="container">
        <div className="section-header">
          <span className="section-label">Before You Book</span>
          <h2 id="catering-details-heading" className="section-title">Catering Details</h2>
        </div>
        <div className="catering-details-grid">
          <dl className="catering-facts">
            {facts.map((f) => (
              <div key={f.label} className="catering-fact">
                <dt>{f.label}</dt>
                <dd>{f.body}</dd>
              </div>
            ))}
          </dl>
          <div className="catering-details-faq">{faq}</div>
        </div>
      </div>
    </section>
  );
}

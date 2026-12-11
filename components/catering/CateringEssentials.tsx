import {
  CATERING_MIN_NOTICE_BUSINESS_DAYS,
  PAN_SIZES,
  cateringServiceAreas,
  formatDollars,
} from '@/lib/catering-policy';

// "Good to Know" cards on /catering: pan sizes, notice, service area and
// minimums, pickup. Values come from lib/catering-policy.ts.
export function CateringEssentials() {
  const [westchester, nyc] = cateringServiceAreas;
  return (
    <div className="catering-essentials">
      <h3 id="catering-essentials-heading" className="catering-essentials-title">Good to Know</h3>
      <dl className="catering-essentials-grid">
        <div className="catering-essential">
          <dt>Pan sizes</dt>
          <dd>
            {PAN_SIZES.half.label} feeds {PAN_SIZES.half.feeds}. {PAN_SIZES.full.label} feeds {PAN_SIZES.full.feeds}.
            Entrées and sides come in both; prices are on each dish below.
          </dd>
        </div>
        <div className="catering-essential">
          <dt>Notice</dt>
          <dd>
            At least {CATERING_MIN_NOTICE_BUSINESS_DAYS} business day ahead. For 100+ guests or holidays, a week
            ahead is best.
          </dd>
        </div>
        <div className="catering-essential">
          <dt>Delivery &amp; minimums</dt>
          <dd>
            {westchester.name}: {formatDollars(westchester.deliveryMinimum)} minimum.
            <br />
            {nyc.name} area: {formatDollars(nyc.deliveryMinimum)} minimum.
          </dd>
        </div>
        <div className="catering-essential">
          <dt>Pickup</dt>
          <dd>No minimum. Pick up from Ossining, White Plains or Mount Vernon.</dd>
        </div>
      </dl>
    </div>
  );
}

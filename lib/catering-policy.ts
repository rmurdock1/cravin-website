// Catering terms shown on /catering (the quick-facts strip and the Catering Details section), in the catering
// FAQs and in the catering JSON-LD. One place to change them.
//
// Delivery minimum: $300 for both Westchester and NYC, confirmed by the
// catering manager on 2026-12-11. Pickup has no minimum. Change the numbers here.

export const CATERING_MIN_NOTICE_BUSINESS_DAYS = 2;

/** "1 business day" / "2 business days" */
export const noticeText = (n = CATERING_MIN_NOTICE_BUSINESS_DAYS) => `${n} business day${n === 1 ? '' : 's'}`;

export interface CateringServiceArea {
  id: 'westchester' | 'nyc';
  name: string;
  /** Delivered-order minimum in whole dollars, before tax and delivery fee. */
  deliveryMinimum: number;
  note: string;
}

export const cateringServiceAreas: CateringServiceArea[] = [
  {
    id: 'westchester',
    name: 'Westchester County, NY',
    deliveryMinimum: 300,
    note: 'Ossining, White Plains, Mount Vernon and towns across the county',
  },
  {
    id: 'nyc',
    name: 'New York City',
    deliveryMinimum: 300,
    note: 'The Bronx, Manhattan and the rest of the NYC area',
  },
];

export const PAN_SIZES = {
  half: { label: 'Half Pan', feeds: '10–15' },
  full: { label: 'Full Pan', feeds: '40–50' },
} as const;

export const formatDollars = (n: number) => `$${n.toLocaleString('en-US')}`;

/** The delivery minimum when every area shares one (true today). */
export const DELIVERY_MINIMUM = cateringServiceAreas.every(
  (a) => a.deliveryMinimum === cateringServiceAreas[0].deliveryMinimum
)
  ? cateringServiceAreas[0].deliveryMinimum
  : null;

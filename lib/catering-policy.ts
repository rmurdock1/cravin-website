// Catering terms shown on /catering (the "Good to Know" cards), in the catering
// FAQs and in the catering JSON-LD. One place to change them.
//
// Minimums were set 2026-12-11 as defaults (RPM had none and asked for a
// recommendation). They are sized from our own pan prices: the smallest
// sensible Westchester spread, one half-pan entrée plus two half-pan sides for
// 10-15 guests, comes to about $190-$290, so $200 lets a small office lunch
// through while covering a driver. NYC runs are longer (tolls, traffic,
// 1-2 hours each way), so its minimum is set at 2.5x. Change the numbers here.

export const CATERING_MIN_NOTICE_BUSINESS_DAYS = 1;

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
    deliveryMinimum: 200,
    note: 'Ossining, White Plains, Mount Vernon and towns across the county',
  },
  {
    id: 'nyc',
    name: 'New York City',
    deliveryMinimum: 500,
    note: 'The Bronx, Manhattan and the rest of the NYC area',
  },
];

export const PAN_SIZES = {
  half: { label: 'Half Pan', feeds: '10–15' },
  full: { label: 'Full Pan', feeds: '40–50' },
} as const;

export const formatDollars = (n: number) => `$${n.toLocaleString('en-US')}`;

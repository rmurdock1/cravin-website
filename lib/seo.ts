import type { Metadata } from 'next';

type OpenGraph = NonNullable<Metadata['openGraph']>;

/**
 * Social share image: 1200x630 crop of the food-spread hero (the size Facebook,
 * iMessage, Slack and X all render without cropping).
 */
export const OG_IMAGE = {
  url: '/img/og-image.jpg',
  width: 1200,
  height: 630,
  alt: 'Authentic Jamaican food spread featuring jerk chicken, rice and peas, and plantain',
};

/** Site-wide Open Graph defaults, used by the root layout. */
export const baseOpenGraph: OpenGraph = {
  type: 'website',
  locale: 'en_US',
  siteName: 'Cravin Jamaican Cuisine',
  images: [OG_IMAGE],
};

/**
 * Per-page Open Graph. Next.js does NOT deep-merge `openGraph`: a page that sets
 * `openGraph: { url }` replaces the layout's whole object, which silently drops
 * og:image, og:site_name and og:type. That is why the live homepage had no
 * og:image (Owner.com grader, Dec 2026). Every page builds its openGraph
 * through this helper so the shared fields always survive.
 */
export function pageOpenGraph(og: OpenGraph): OpenGraph {
  return { ...baseOpenGraph, ...og };
}

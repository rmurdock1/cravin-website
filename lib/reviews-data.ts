// Google reviews shown on the homepage ("Loved Across Westchester").
//
// Every quote is a real 5-star Google review, copied from the location's
// Google Business Profile (Dec 2026). Quotes may be trimmed with an ellipsis
// for length, but never reworded. Reviewers are shown by first name and last
// initial only. To rotate a review in or out, edit this list; keep at least
// one per open location so the section stays brand-wide.

export type ReviewLocationId = 'ossining' | 'white-plains' | 'mount-vernon';

export interface GoogleReview {
  author: string;
  locationId: ReviewLocationId;
  /** Short highlight shown as the card tag, e.g. the dish they praised. */
  tag: string;
  text: string;
}

export const googleReviews: GoogleReview[] = [
  {
    author: 'Keila',
    locationId: 'mount-vernon',
    tag: 'Worth the Drive',
    text: 'Drove all the way from the Bronx just to get some food from Cravin and they did not disappoint. Jerk chicken fire!!! Curry goat delicious. Worth the drive!',
  },
  {
    author: 'Patrick H.',
    locationId: 'ossining',
    tag: 'Jerk Chicken',
    text: 'One thing I have missed since I moved out of the Bronx to Northern Westchester is a good Caribbean food spot… Well this place fills that void. Their rice and peas were hot and fresh. Jerk Chicken was well seasoned and tasty. And they give you good portions.',
  },
  {
    author: 'Alice R.',
    locationId: 'white-plains',
    tag: 'Oxtail',
    text: 'Just picked up my takeout order: 2 Large oxtail, Extra gravy, Extra side of plantains, Chicken curry. EVERYTHING is fresh and absolutely delicious!! Hitting the spot!!!',
  },
  {
    author: 'Arlenia L.',
    locationId: 'mount-vernon',
    tag: 'Escovitch Fish',
    text: 'I simply enjoyed the escovitch fish… It really was good. And the service was excellent. The employees were polite, professional, and kind… Definitely my new weekly spot.',
  },
  {
    author: 'Monica R.',
    locationId: 'white-plains',
    tag: 'Family Owned',
    text: 'I remember when this gentleman only had one store in Ossining. Imagine my surprise when I went to White Plains and saw that he spread his wings. The food was amazing. I had the oxtails and it was fantastic.',
  },
  {
    author: 'Athena D.',
    locationId: 'ossining',
    tag: 'Customer Service',
    text: 'Delicious food, clean environment and great customer service!!!',
  },
];

/**
 * Per-location Google links. `reviewUrl` is Google's official "Get more
 * reviews" short link (opens the write-a-review dialog for that store);
 * `readUrl` opens the store's Google Maps listing where all reviews show.
 */
export const googleReviewLinks: Record<ReviewLocationId, { readUrl: string; reviewUrl: string }> = {
  'mount-vernon': {
    readUrl: 'https://www.google.com/maps/search/?api=1&query=Cravin+Jamaican+Cuisine+Mount+Vernon',
    reviewUrl: 'https://g.page/r/CRfi2JEFGU2pEAI/review',
  },
  'white-plains': {
    readUrl: 'https://www.google.com/maps/search/?api=1&query=Cravin+Jamaican+Cuisine+White+Plains',
    reviewUrl: 'https://g.page/r/Ca5uayZl0fuXEAI/review',
  },
  ossining: {
    readUrl: 'https://www.google.com/maps/search/?api=1&query=Cravin+Jamaican+Cuisine+Ossining',
    reviewUrl: 'https://g.page/r/Ca8vJEz2UZTBEAI/review',
  },
};

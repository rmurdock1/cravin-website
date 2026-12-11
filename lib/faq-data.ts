import { cateringServiceAreas, CATERING_MIN_NOTICE_BUSINESS_DAYS, formatDollars } from '@/lib/catering-policy';

const [westchester, nyc] = cateringServiceAreas;

// Shared FAQ content — consumed by both the visible on-page FAQ sections and
// the FAQPage JSON-LD. Answers are plain text (no HTML) so they serialize
// cleanly into structured data and read well when cited by AI answer engines.

export interface FaqItem {
  question: string;
  answer: string;
}

// Shown on the Catering page. Weighted toward high-intent catering questions.
export const cateringFaqs: FaqItem[] = [
  {
    question: 'How many guests can Cravin cater?',
    answer:
      'We cater events from 10 to 500 guests. Whether it’s a small office lunch or a 400-person corporate event, we scale the menu and pan sizes to fit your headcount.',
  },
  {
    question: 'How much does Jamaican catering cost per person?',
    answer:
      'Catering typically runs about $15 to $25 per person depending on the menu, sides, and number of guests. Use the quote builder on our catering page for an instant estimate, or call us for a custom package.',
  },
  {
    question: 'How far in advance should I book catering?',
    answer:
      `We need at least ${CATERING_MIN_NOTICE_BUSINESS_DAYS} business day of notice for any catering order. For large events (100+ guests), weddings or holidays, booking a week or more ahead is best so we can lock in your menu and headcount.`,
  },
  {
    question: 'What types of events do you cater?',
    answer:
      'We cater corporate lunches, weddings, birthdays, graduations, memorials, holiday parties, and community events across Westchester County. We’ve served Amazon, the U.S. Army, Coca-Cola, Northwell Health, NewYork-Presbyterian, and The Children’s Village.',
  },
  {
    question: 'Do you offer vegetarian, vegan, or gluten-free catering options?',
    answer:
      'Yes. Our menu includes vegetarian and vegan dishes like veggie stew and callaloo, and many entrées are naturally gluten-free. Add dietary notes when you request a quote and we’ll build a spread that works for your group.',
  },
  {
    question: 'What areas do you serve for catering and delivery?',
    answer:
      `We cater across Westchester County, NY (including Ossining, White Plains, and Mount Vernon) and the New York City area. Catering delivery is arranged directly with us; everyday delivery is available through Uber Eats.`,
  },
  {
    question: 'Is there a minimum order for catering?',
    answer:
      westchester.deliveryMinimum === nyc.deliveryMinimum
        ? `Delivered catering orders have a ${formatDollars(westchester.deliveryMinimum)} minimum, before tax and delivery, anywhere we deliver in Westchester County or the New York City area. Pickup orders from any of our three locations have no minimum.`
        : `Delivered catering orders have a minimum of ${formatDollars(westchester.deliveryMinimum)} in Westchester County and ${formatDollars(nyc.deliveryMinimum)} for the New York City area, before tax and delivery. Pickup orders from any of our three locations have no minimum.`,
  },
  {
    question: 'How do I place a catering order?',
    answer:
      'Build your order and request a quote on our catering page, order through ezCater, or call any location directly. A catering manager follows up to confirm the details, menu, and delivery or pickup time.',
  },
];

// Shown on the Locations page. General visit/ordering questions for local SEO.
export const visitFaqs: FaqItem[] = [
  {
    question: 'Where is Cravin Jamaican Cuisine located?',
    answer:
      'We have three locations in Westchester County, NY: 109 Main Street in Ossining, 74 Mamaroneck Ave in White Plains, and 529 Gramatan Ave in Mount Vernon.',
  },
  {
    question: 'Are you open on Sundays?',
    answer:
      'No, all three Cravin locations are closed on Sundays. Ossining is open Monday to Thursday 8am–8pm and Friday to Saturday 8am–9pm. White Plains and Mount Vernon are open Monday to Wednesday 8am–9pm and Thursday to Saturday 8am–10pm.',
  },
  {
    question: 'Do you offer delivery or takeout?',
    answer:
      'Yes. You can order delivery through Uber Eats from any location, or call the shop directly for pickup. For events, we offer full catering with delivery across Westchester.',
  },
  {
    question: 'What is on the menu?',
    answer:
      'Our menu features authentic Jamaican dishes including jerk chicken, oxtail, curry goat, brown stew chicken, ackee & saltfish, jerk salmon, and curry shrimp, plus baked goods like Jamaican patties and coco bread, and drinks like sorrel and homemade ginger beer.',
  },
  {
    question: 'Do you have vegetarian or gluten-free options?',
    answer:
      'Yes. Vegetarian and vegan options include veggie stew and callaloo, and many dishes such as ackee & saltfish and curry goat are gluten-free. Ask any location for the full list.',
  },
  {
    question: 'Do you take reservations?',
    answer:
      'Our locations are primarily counter-service and walk-in, so no reservation is needed. For group events and large orders, contact us about catering or a custom order.',
  },
];

// Shown on the homepage. A short mix of visit and catering questions, pulled
// from the lists above so the answers stay in one place.
export const homeFaqs: FaqItem[] = [
  visitFaqs[0], // Where are you located?
  visitFaqs[1], // Open on Sundays? (hours)
  visitFaqs[2], // Delivery or takeout?
  visitFaqs[3], // What is on the menu?
  cateringFaqs[0], // How many guests can you cater?
  cateringFaqs[5], // What areas do you serve?
];

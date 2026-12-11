// Lightweight GA4 event layer.
//
// Reuses the existing gtag tag already loaded site-wide in
// components/analytics/GoogleAnalytics.tsx (keyed off NEXT_PUBLIC_GA_ID). This
// file adds NO second analytics install — it only emits events onto the tag
// that is already there.
//
// Every function is client-safe: it no-ops during SSR, and when gtag has not
// loaded (e.g. a deploy preview or local dev without NEXT_PUBLIC_GA_ID) it
// falls back to a dataLayer push so events stay observable for verification.

import { locations } from './site-data';

// ---------------------------------------------------------------------------
// Core emit
// ---------------------------------------------------------------------------

type GtagParams = Record<string, unknown>;

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
    dataLayer?: unknown[];
  }
}

/** Strip undefined values so GA4 event params stay clean. */
function clean(params: GtagParams): GtagParams {
  const out: GtagParams = {};
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') out[k] = v;
  }
  return out;
}

export function trackEvent(name: string, params: GtagParams = {}): void {
  if (typeof window === 'undefined') return;
  const payload = clean(params);
  const w = window;
  w.dataLayer = w.dataLayer || [];
  // If the GA library hasn't defined gtag yet (can happen on /success, where we
  // fire in useEffect before the afterInteractive GA script runs), install the
  // standard gtag shim. It queues the hit in the correct arguments format so
  // GA4 sends it once the library loads — NOT a GTM-style object push, which a
  // real gtag tag would ignore.
  if (typeof w.gtag !== 'function') {
    w.gtag = function gtag() {
      // gtag.js only accepts the Arguments object here; a rest-parameter array is ignored.
      // eslint-disable-next-line prefer-rest-params
      w.dataLayer!.push(arguments);
    };
  }
  w.gtag('event', name, payload);
}

// ---------------------------------------------------------------------------
// Link classification helpers (data-driven off site-data)
// ---------------------------------------------------------------------------

const ORDER_PROVIDERS: { match: RegExp; provider: string }[] = [
  { match: /ubereats\.com/i, provider: 'ubereats' },
  { match: /ezcater\.com/i, provider: 'ezcater' },
  { match: /doordash\.com/i, provider: 'doordash' },
  { match: /toasttab\.com/i, provider: 'toast' },
  { match: /chownow\.com/i, provider: 'chownow' },
  { match: /grubhub\.com/i, provider: 'grubhub' },
  { match: /seamless\.com/i, provider: 'seamless' },
  { match: /slicelife\.com/i, provider: 'slice' },
];

/** Returns the ordering provider for an outbound href, or null. */
export function orderProviderFromHref(href: string): string | null {
  for (const p of ORDER_PROVIDERS) if (p.match.test(href)) return p.provider;
  return null;
}

/** True for a Google Maps "Get Directions" link (not an embed iframe). */
export function isDirectionsHref(href: string): boolean {
  return /google\.[^/]+\/maps\/dir/i.test(href) || /google\.[^/]+\/maps.*[?&]destination=/i.test(href);
}

/**
 * Best-effort resolve which restaurant a link belongs to, by matching the href
 * against known per-location phone numbers, directions URLs, and provider URLs.
 */
export function locationFromHref(href: string): string | undefined {
  const telDigits = href.startsWith('tel:') ? href.replace(/\D/g, '') : null;
  for (const loc of locations) {
    if (telDigits && loc.phone.replace(/\D/g, '') === telDigits) return loc.shortName;
    if (href.includes(loc.googleMapsUrl)) return loc.shortName;
    if (loc.ordering.ubereats && href.startsWith(loc.ordering.ubereats)) return loc.shortName;
    if (loc.ordering.ezcater && href.startsWith(loc.ordering.ezcater)) return loc.shortName;
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Catering lead value + form-submit dispatch
// ---------------------------------------------------------------------------

/**
 * Dollar value of a catering lead, derived ONLY from a real priced cart
 * (Build Your Order). Quick-Inquiry leads have no cart, so they return null —
 * they are still counted as conversions but carry no fabricated value. We do
 * not estimate revenue from a per-head guess.
 */
export function computeCateringLeadValue(
  get: (key: string) => string | null
): { value: number; basis: 'cart_total' } | null {
  const cart = parseFloat((get('lead_value') || '').replace(/[^0-9.]/g, ''));
  if (!Number.isNaN(cart) && cart > 0) {
    return { value: Math.round(cart * 100) / 100, basis: 'cart_total' };
  }
  return null;
}

// ---------------------------------------------------------------------------
// First-touch UTM capture (obj 6 — make GBP / Maps / QR traffic legible)
// ---------------------------------------------------------------------------
// GA4 already attributes the *session* from the landing page_view's UTMs, so
// campaign attribution is not lost on the first internal <Link> click. We
// additionally stash the landing UTMs for the session and stamp them onto
// catering leads, so a lead can be traced to the GBP/QR source that produced it.

const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];
const UTM_STORE_KEY = 'firstTouchUtms';

// The session's landing path (no query string, so nothing a visitor typed can
// ride along). Kept apart from the UTM stash so GA4 params stay unchanged; it is
// only sent with catering leads to our own endpoint.
const LANDING_STORE_KEY = 'firstTouchLanding';

export function captureFirstTouchUtms(): void {
  if (typeof window === 'undefined') return;
  try {
    if (!sessionStorage.getItem(LANDING_STORE_KEY)) {
      sessionStorage.setItem(LANDING_STORE_KEY, window.location.pathname.slice(0, 200));
    }
    if (sessionStorage.getItem(UTM_STORE_KEY)) return; // first touch only
    const sp = new URLSearchParams(window.location.search);
    const utms: Record<string, string> = {};
    for (const k of UTM_KEYS) {
      const v = sp.get(k);
      if (v) utms[k] = v;
    }
    const gclid = sp.get('gclid');
    if (gclid) utms.gclid = gclid;
    if (Object.keys(utms).length) sessionStorage.setItem(UTM_STORE_KEY, JSON.stringify(utms));
  } catch {
    /* sessionStorage unavailable — skip */
  }
}

export function getFirstTouchUtms(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    return JSON.parse(sessionStorage.getItem(UTM_STORE_KEY) || '{}');
  } catch {
    return {};
  }
}

/** First-touch UTMs plus landing path, stored on catering leads (never sent to GA4). */
export function getLeadAttribution(): Record<string, string> {
  const out = { ...getFirstTouchUtms() };
  try {
    const landing = sessionStorage.getItem(LANDING_STORE_KEY);
    if (landing) out.landing_page = landing;
  } catch {
    /* sessionStorage unavailable */
  }
  return out;
}

// sessionStorage key for the submit -> /success conversion relay.
const CONVERSION_KEY = 'cateringConversion';

interface PendingEvent {
  name: string;
  params: GtagParams;
}

/**
 * Build (but do not fire) the GA4 events for a submitted form. Catering forms
 * produce GA4's recommended `generate_lead` (with value/currency) plus a
 * `catering_request` alias for report clarity, plus `form_success` so the
 * form funnel is complete; other forms produce only `form_success`. (Not `form_submit`: GA4 Enhanced measurement sends its own
 * form_submit on every submit attempt, and the two would merge in reports.)
 */
function buildFormEvents(get: (key: string) => string | null): PendingEvent[] {
  const formName = get('form-name') || 'unknown';
  const pagePath = typeof window !== 'undefined' ? window.location.pathname : undefined;

  if (formName === 'catering-order' || formName === 'catering-inquiry') {
    // value/currency only when there's a real cart total; inquiry leads count
    // as conversions but carry no fabricated dollar value.
    const lead = computeCateringLeadValue(get);
    const guestsRaw = get('guest_count');
    const guests = guestsRaw ? parseInt(guestsRaw.replace(/[^0-9]/g, ''), 10) : undefined;
    const params: GtagParams = {
      ...getFirstTouchUtms(), // trace the lead to its GBP/QR/campaign source
      ...(lead ? { currency: 'USD', value: lead.value, value_basis: lead.basis } : {}),
      form_name: formName,
      form_type: get('form_type') || formName,
      // Always send a location so it is never "(not set)" in GA4. A real pick
      // from the Preferred Location field wins; 'unspecified' is the explicit
      // sentinel for "customer did not choose" (distinct from the param being
      // absent). Applies to build-order AND quick-inquiry, and to the
      // catering_request alias below.
      location: get('location') || 'unspecified',
      event_type: get('event_type') || undefined,
      guest_count: Number.isFinite(guests) ? guests : undefined,
      event_date: get('event_date') || undefined,
      page_path: pagePath,
    };
    // form_success fires for catering too (since 2026-12), so the GA4 funnel
    // form_start -> form_success -> generate_lead reads in order. Before this,
    // form_success fired only for contact/careers, so November showed 10
    // successes against 19 leads. generate_lead/catering_request are unchanged.
    return [
      { name: 'form_success', params: { form_name: formName, form_type: params.form_type, location: params.location, page_path: pagePath } },
      { name: 'generate_lead', params },
      { name: 'catering_request', params },
    ];
  }
  return [{ name: 'form_success', params: { form_name: formName, page_path: pagePath } }];
}

/**
 * Stash the conversion events for a successful form submit into sessionStorage,
 * to be fired on the /success page. Firing here (right before the navigation to
 * /success) would race the page unload and lose the gtag beacon — the whole
 * reason conversions weren't reaching GA4. Called from lib/netlify-forms.ts.
 */
export function stashFormConversion(formData: FormData): void {
  if (typeof window === 'undefined') return;
  const get = (key: string): string | null => {
    const v = formData.get(key);
    return typeof v === 'string' ? v : null;
  };
  const events = buildFormEvents(get);
  if (!events.length) return;
  try {
    sessionStorage.setItem(CONVERSION_KEY, JSON.stringify({ events }));
  } catch {
    // sessionStorage unavailable (private mode quota etc.) — skip silently.
  }
}

// Wait until gtag is defined by the GA library (which also queues config just
// before), then run cb so the event is sent AFTER config. Falls back to firing
// anyway after ~4s so a blocked/slow GA still queues the hit via the shim.
function whenGtagReady(cb: () => void, tries = 40): void {
  if (typeof window !== 'undefined' && typeof window.gtag === 'function') {
    cb();
    return;
  }
  if (tries <= 0) {
    cb();
    return;
  }
  setTimeout(() => whenGtagReady(cb, tries - 1), 100);
}

/**
 * Read any stashed conversion from sessionStorage and fire it on the current
 * (already-loaded, stable) page. Called on /success mount. Clears the stash
 * first so a remount can't double-fire.
 */
export function flushStashedConversions(): void {
  if (typeof window === 'undefined') return;
  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(CONVERSION_KEY);
  } catch {
    return;
  }
  if (!raw) return;
  try {
    sessionStorage.removeItem(CONVERSION_KEY);
  } catch {
    /* ignore */
  }
  let events: PendingEvent[] | undefined;
  try {
    events = JSON.parse(raw).events;
  } catch {
    return;
  }
  if (!events || !events.length) return;
  whenGtagReady(() => {
    for (const e of events) trackEvent(e.name, e.params);
  });
}

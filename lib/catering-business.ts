// Groups catering contacts by the business they work for, so repeat companies
// stand out (several people from one office, or one person asking many times).
// A contact belongs to a business by its company name, or, when that is blank,
// by a work email domain. Personal email domains never form a business.

const FREE_DOMAINS = new Set([
  'gmail.com', 'googlemail.com', 'yahoo.com', 'ymail.com', 'hotmail.com', 'outlook.com', 'live.com', 'msn.com',
  'aol.com', 'icloud.com', 'me.com', 'mac.com', 'protonmail.com', 'proton.me', 'comcast.net', 'verizon.net',
  'optonline.net', 'att.net', 'sbcglobal.net', 'optimum.net', 'gmx.com', 'mail.com', 'zoho.com',
]);

const SUFFIXES = /\b(incorporated|inc|llc|l\.l\.c|ltd|limited|corp|corporation|co|company|pllc|pc|lp|llp)\b\.?/g;

/** "Common Cause New York, Inc." and "common cause new york" -> "common cause new york". */
export function businessKeyFromName(company: string | null | undefined): string | null {
  if (!company) return null;
  const key = company
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(SUFFIXES, ' ')
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return key.length >= 2 ? key : null;
}

/** "jane@commoncause.org" -> "commoncause.org"; personal domains -> null. */
export function workDomain(email: string | null | undefined): string | null {
  const domain = email?.split('@')[1]?.trim().toLowerCase();
  if (!domain || !domain.includes('.') || FREE_DOMAINS.has(domain)) return null;
  return domain;
}

export interface BusinessContact {
  id: string;
  full_name: string;
  email: string | null;
  company: string | null;
}

export interface Business<C extends BusinessContact> {
  key: string;
  /** The company name as most contacts wrote it, or the email domain. */
  name: string;
  /** "domain" when only a shared work email domain ties them together. */
  basis: 'company' | 'domain';
  contacts: C[];
}

/**
 * Businesses from a list of contacts. A contact with a company name joins that
 * company; one without joins a company already seen with the same work domain,
 * or a group named after the domain.
 */
export function groupByBusiness<C extends BusinessContact>(contacts: C[]): Business<C>[] {
  type Group = { names: Map<string, number>; domains: Set<string>; contacts: C[]; basis: 'company' | 'domain' };
  const groups = new Map<string, Group>();
  const domainToKey = new Map<string, string>();
  const later: C[] = [];

  for (const c of contacts) {
    const key = businessKeyFromName(c.company);
    if (!key) {
      later.push(c);
      continue;
    }
    const g: Group = groups.get(key) ?? { names: new Map(), domains: new Set(), contacts: [], basis: 'company' };
    const name = c.company!.trim();
    g.names.set(name, (g.names.get(name) ?? 0) + 1);
    g.contacts.push(c);
    const d = workDomain(c.email);
    if (d) {
      g.domains.add(d);
      if (!domainToKey.has(d)) domainToKey.set(d, key);
    }
    groups.set(key, g);
  }

  for (const c of later) {
    const d = workDomain(c.email);
    if (!d) continue;
    const key = domainToKey.get(d) ?? `@${d}`;
    const g: Group = groups.get(key) ?? { names: new Map([[d, 1]]), domains: new Set([d]), contacts: [], basis: 'domain' };
    g.contacts.push(c);
    groups.set(key, g);
  }

  return [...groups.entries()].map(([key, g]) => ({
    key,
    name: [...g.names.entries()].sort((a, b) => b[1] - a[1])[0][0],
    basis: g.basis,
    contacts: g.contacts,
  }));
}

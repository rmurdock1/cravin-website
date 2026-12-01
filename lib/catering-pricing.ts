import { cateringItems } from '@/lib/catering-data';

// Server-side cart pricing. The browser sends item ids, sizes and quantities;
// prices always come from lib/catering-data.ts, never from the request.

export type PanSize = 'half' | 'full' | 'single';

export interface CartLine {
  id: string;
  name: string;
  size: PanSize;
  qty: number;
  price_cents: number;
}

export interface PricedCart {
  lines: CartLine[];
  total_cents: number;
  /** Lines that were dropped: unknown item, unavailable size or bad quantity. */
  rejected: number;
}

export const MAX_CART_LINES = 60;
export const MAX_LINE_QTY = 99;

export function unitPriceCents(id: string, size: PanSize): number | null {
  const item = cateringItems.find((i) => i.id === id);
  if (!item) return null;
  if (size === 'half') return item.priceHalfCents;
  if (size === 'full') return item.priceFullCents;
  return item.priceSingleCents;
}

/** Re-price untrusted cart input. Accepts the parsed `cart_json` field (an array
 *  of { id, size, qty }); anything else is treated as an empty cart. Duplicate
 *  id+size lines are merged. */
export function priceCart(input: unknown): PricedCart {
  if (!Array.isArray(input)) return { lines: [], total_cents: 0, rejected: 0 };

  const merged = new Map<string, CartLine>();
  let rejected = 0;
  for (const raw of input.slice(0, MAX_CART_LINES)) {
    const r = (raw ?? {}) as Record<string, unknown>;
    const id = typeof r.id === 'string' ? r.id : '';
    const size = r.size === 'half' || r.size === 'full' || r.size === 'single' ? r.size : null;
    const qty = Number(r.qty);
    const price = size ? unitPriceCents(id, size) : null;
    if (!size || price === null || !Number.isInteger(qty) || qty < 1 || qty > MAX_LINE_QTY) {
      rejected++;
      continue;
    }
    const key = `${id}:${size}`;
    const existing = merged.get(key);
    if (existing) {
      existing.qty = Math.min(MAX_LINE_QTY, existing.qty + qty);
    } else {
      const name = cateringItems.find((i) => i.id === id)!.name;
      merged.set(key, { id, name, size, qty, price_cents: price });
    }
  }
  rejected += Math.max(0, input.length - MAX_CART_LINES);

  const lines = [...merged.values()];
  const total_cents = lines.reduce((sum, l) => sum + l.price_cents * l.qty, 0);
  return { lines, total_cents, rejected };
}

/** "123.45" or "$1,234" -> cents, or null. */
export function dollarsToCents(v: string | null | undefined): number | null {
  if (!v) return null;
  const n = parseFloat(v.replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
}

// Order pricing. Pure functions, no I/O, covered by unit tests in pricing.test.ts.

export type PricingInput = {
  bags: number;
  perBagCents: number;
  minBags: number;
  underMinimumFeeCents: number;
  platformFeePct: number;
};

export type OrderPricing = {
  bagsCents: number;
  deliveryFeeCents: number;
  totalCents: number;
  platformFeeCents: number;
  runnerPayoutCents: number;
};

/**
 * Total = bags x per-bag price, plus the under-minimum delivery fee when fewer than the minimum bags.
 * Platform keeps platform_fee_pct of the total (rounded to the nearest cent); the Runner gets the rest.
 */
export function priceOrder(input: PricingInput): OrderPricing {
  const bags = Math.max(1, Math.floor(input.bags));
  const bagsCents = bags * input.perBagCents;
  const deliveryFeeCents = bags < input.minBags ? input.underMinimumFeeCents : 0;
  const totalCents = bagsCents + deliveryFeeCents;
  const platformFeeCents = Math.round((totalCents * input.platformFeePct) / 100);
  return {
    bagsCents,
    deliveryFeeCents,
    totalCents,
    platformFeeCents,
    runnerPayoutCents: totalCents - platformFeeCents,
  };
}

/** Late cancel: flat fee, split between the Runner and the platform. */
export function priceLateCancel(feeCents: number, runnerCents: number) {
  return {
    totalCents: feeCents,
    runnerPayoutCents: runnerCents,
    platformFeeCents: feeCents - runnerCents,
  };
}

/**
 * Parses the marketing-site bag selection ("2 bags", "5 or more bags", "Under 2 bags ($10 delivery fee)")
 * or a plain number. Returns the estimated bag count.
 */
export function parseBags(value: string | number | null | undefined): number | null {
  if (typeof value === "number") return Number.isFinite(value) && value >= 1 ? Math.floor(value) : null;
  if (!value) return null;
  const v = String(value).trim().toLowerCase();
  if (v.startsWith("under")) return 1;
  const m = v.match(/(\d+)/);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  return n >= 1 ? n : null;
}

export function formatCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}$${(abs / 100).toFixed(2)}`;
}

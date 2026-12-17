// Numbers for the Linen Concierge recruiting pages, computed from settings so the copy always matches real pricing.
import { formatCents, priceOrder, RUSH_PCT } from "@/lib/pricing";

export type PitchSettings = {
  platform_fee_pct: number;
  per_bag_cents: number;
  min_bags: number;
  under_minimum_fee_cents: number;
};

/** The Linen Concierge's share of each order, in percent. */
export function runnerSharePct(settings: Pick<PitchSettings, "platform_fee_pct">): number {
  return 100 - settings.platform_fee_pct;
}

/**
 * Linen Concierge's share percent, the Linen Concierge's pay on a standard order (the minimum number of bags, no rush, no
 * specialty items) and the rush percent.
 */
export function runnerPitchNumbers(settings: PitchSettings) {
  const standard = priceOrder({
    bags: settings.min_bags,
    perBagCents: settings.per_bag_cents,
    minBags: settings.min_bags,
    underMinimumFeeCents: settings.under_minimum_fee_cents,
    platformFeePct: settings.platform_fee_pct,
  });
  return {
    runnerPct: runnerSharePct(settings),
    standardPay: formatCents(standard.runnerPayoutCents),
    standardBags: settings.min_bags,
    rushPct: RUSH_PCT,
  };
}

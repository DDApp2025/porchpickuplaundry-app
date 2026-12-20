// The public service facts answered by GET /api/public-facts (LAUNCH_PLAN.md section 14). Pure, no I/O.
// porchpickuplaundry.com builds its facts page, llms.txt and JSON-LD from this, so every number here comes from
// settings (or from the pricing rules that use them), never typed twice.

import { billedBags, rushFee, SPECIALTY_KINDS } from "@/lib/pricing";
import type { AppSettings } from "@/lib/settings";
import { translator } from "@/i18n/translate";

export type PublicFacts = {
  currency: "USD";
  perBagCents: number;
  minBags: number;
  /** The smallest order: the minimum bag count at the bag price. */
  minOrderCents: number;
  rushPct: number;
  /** One bag with Rush. */
  rushPerBagCents: number;
  /** The smallest Rush order. */
  rushMinOrderCents: number;
  specialty: { kind: string; nameEn: string; nameEs: string; cents: number }[];
  /** The Linen Concierge's percent of each order (everything the platform fee does not keep). */
  conciergePct: number;
  /** Tips go to the Linen Concierge in full. */
  tipsToConciergePct: 100;
  serviceZips: string[];
  bookingOpen: boolean;
};

type FactSettings = Pick<
  AppSettings,
  "per_bag_cents" | "min_bags" | "rush_pct" | "platform_fee_pct" | "comforter_cents" | "dog_bed_cents" | "large_blanket_cents" | "service_area_zips"
>;

function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function publicFacts(settings: FactSettings, bookingOpen: boolean): PublicFacts {
  const minOrderCents = billedBags(settings.min_bags, settings.min_bags) * settings.per_bag_cents;
  const en = translator("en", "order");
  const es = translator("es", "order");
  const manyKey = { comforter: "comforterMany", dog_bed: "dogBedMany", large_blanket: "largeBlanketMany" } as const;
  return {
    currency: "USD",
    perBagCents: settings.per_bag_cents,
    minBags: settings.min_bags,
    minOrderCents,
    rushPct: settings.rush_pct,
    rushPerBagCents: settings.per_bag_cents + rushFee(settings.per_bag_cents, settings.rush_pct),
    rushMinOrderCents: minOrderCents + rushFee(minOrderCents, settings.rush_pct),
    specialty: SPECIALTY_KINDS.map((k) => ({
      kind: k.kind,
      nameEn: capitalize(en(manyKey[k.kind])),
      nameEs: capitalize(es(manyKey[k.kind])),
      cents: settings[k.settingKey],
    })),
    conciergePct: 100 - settings.platform_fee_pct,
    tipsToConciergePct: 100,
    serviceZips: [...settings.service_area_zips].map(String).sort(),
    bookingOpen,
  };
}

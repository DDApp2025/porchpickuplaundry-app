// Order pricing. Pure functions, no I/O, covered by unit tests in pricing.test.ts.

import type { Locale } from "@/i18n/config";
import { translator, type Translator } from "@/i18n/translate";

/** Rush service adds this percent to the order subtotal (setting `rush_pct`): 100, so Rush is double the regular price. */
export const DEFAULT_RUSH_PCT = 100;

/** The Rush percent orders were booked at before the new pricing (2026-12-17). Used when an order has none stored. */
export const LEGACY_RUSH_PCT = 25;

/** The Rush percent an order was booked at. */
export function orderRushPct(order: { rush_pct?: number | null }): number {
  return order.rush_pct ?? LEGACY_RUSH_PCT;
}

/** The platform fee percent an order was booked at (the current setting for an order that has none stored). */
export function orderPlatformFeePct(order: { platform_fee_pct?: number | null }, settings: { platform_fee_pct: number }): number {
  return order.platform_fee_pct ?? settings.platform_fee_pct;
}

/** The Linen Concierge's percent of an order: everything the platform does not keep. */
export function orderRunnerPct(order: { platform_fee_pct?: number | null }, settings: { platform_fee_pct: number }): number {
  return 100 - orderPlatformFeePct(order, settings);
}

/** Specialty items a Linen Concierge can add at pickup. The price of each comes from settings (key `<kind>_cents`). */
export const SPECIALTY_KINDS = [
  { kind: "comforter", label: "Comforter", plural: "Comforters", settingKey: "comforter_cents" },
  { kind: "dog_bed", label: "Dog bed", plural: "Dog beds", settingKey: "dog_bed_cents" },
  { kind: "large_blanket", label: "Large blanket", plural: "Large blankets", settingKey: "large_blanket_cents" },
] as const;

export type SpecialtyKind = (typeof SPECIALTY_KINDS)[number]["kind"];

/** One specialty item line stored on the order, with the unit price frozen at pickup. */
export type SpecialtyItem = { kind: SpecialtyKind; label: string; count: number; unit_cents: number };

/** Most of one specialty item a Linen Concierge can enter. */
export const MAX_SPECIALTY_COUNT = 20;

export type PricingInput = {
  bags: number;
  perBagCents: number;
  /** Fewer bags than this are billed as this many (the 2-bag minimum). */
  minBags: number;
  platformFeePct: number;
  /** Rush service: adds rushPct percent of the subtotal. */
  rush?: boolean;
  /** The Rush percent (setting `rush_pct` for a new booking, the order's own for an order already booked). */
  rushPct?: number;
  /** Specialty items added at pickup. */
  specialtyItems?: SpecialtyItem[];
};

export type OrderPricing = {
  bagsCents: number;
  deliveryFeeCents: number;
  specialtyCents: number;
  rushFeeCents: number;
  totalCents: number;
  platformFeeCents: number;
  runnerPayoutCents: number;
};

/** Total of the specialty item lines. */
export function specialtyTotal(items: SpecialtyItem[] | null | undefined): number {
  return (items ?? []).reduce((sum, i) => sum + Math.max(0, Math.floor(i.count)) * Math.max(0, i.unit_cents), 0);
}

/** Rush fee: rushPct percent of the subtotal, rounded to the nearest cent. */
export function rushFee(subtotalCents: number, rushPct: number = DEFAULT_RUSH_PCT): number {
  return Math.round((subtotalCents * rushPct) / 100);
}

/** Bags billed: the real count, but never fewer than the minimum (the price never goes below the 2-bag minimum). */
export function billedBags(bags: number, minBags: number): number {
  return Math.max(Math.max(1, Math.floor(bags)), Math.max(1, Math.floor(minBags)));
}

/**
 * Subtotal = billed bags x per-bag price (fewer than the minimum are billed as the minimum; there is no
 * under-minimum fee any more), plus specialty items. Rush adds rushPct percent of that subtotal, rounded to
 * the nearest cent. Total = subtotal + rush fee.
 * Platform keeps platform_fee_pct of the total (rounded to the nearest cent); the Linen Concierge gets the rest,
 * so the Linen Concierge's share includes the rush fee and the specialty items.
 */
export function priceOrder(input: PricingInput): OrderPricing {
  const bagsCents = billedBags(input.bags, input.minBags) * input.perBagCents;
  const deliveryFeeCents = 0;
  const specialtyCents = specialtyTotal(input.specialtyItems);
  const subtotal = bagsCents + deliveryFeeCents + specialtyCents;
  const rushFeeCents = input.rush ? rushFee(subtotal, input.rushPct ?? DEFAULT_RUSH_PCT) : 0;
  const totalCents = subtotal + rushFeeCents;
  const platformFeeCents = Math.round((totalCents * input.platformFeePct) / 100);
  return {
    bagsCents,
    deliveryFeeCents,
    specialtyCents,
    rushFeeCents,
    totalCents,
    platformFeeCents,
    runnerPayoutCents: totalCents - platformFeeCents,
  };
}

/**
 * Builds the specialty item lines from the counts a Linen Concierge entered and the current prices.
 * Items with a count of 0 are left out. Returns null if a count is not a whole number from 0 to MAX_SPECIALTY_COUNT.
 */
export function buildSpecialtyItems(
  counts: Partial<Record<SpecialtyKind, unknown>>,
  prices: Record<SpecialtyKind, number>,
): SpecialtyItem[] | null {
  const items: SpecialtyItem[] = [];
  for (const k of SPECIALTY_KINDS) {
    const raw = counts[k.kind];
    const text = raw === undefined || raw === null ? "" : String(raw).trim();
    if (text === "") continue;
    if (!/^\d+$/.test(text)) return null;
    const count = Number(text);
    if (count > MAX_SPECIALTY_COUNT) return null;
    if (count > 0) items.push({ kind: k.kind, label: k.label, count, unit_cents: prices[k.kind] });
  }
  return items;
}

/** Reads specialty item lines stored on an order (jsonb), ignoring anything malformed. */
export function readSpecialtyItems(value: unknown): SpecialtyItem[] {
  if (!Array.isArray(value)) return [];
  const kinds = new Set<string>(SPECIALTY_KINDS.map((k) => k.kind));
  return value.flatMap((v) => {
    if (!v || typeof v !== "object") return [];
    const o = v as Record<string, unknown>;
    if (typeof o.kind !== "string" || !kinds.has(o.kind)) return [];
    const count = Number(o.count);
    const unit = Number(o.unit_cents);
    if (!Number.isInteger(count) || count < 1 || !Number.isInteger(unit) || unit < 0) return [];
    return [{ kind: o.kind as SpecialtyKind, label: typeof o.label === "string" ? o.label : o.kind, count, unit_cents: unit }];
  });
}

type OrderTextKey = Parameters<Translator<"order">>[0];

/** Translation keys (namespace "order") for each specialty item name, singular and plural. */
const SPECIALTY_TEXT: Record<SpecialtyKind, [OrderTextKey, OrderTextKey]> = {
  comforter: ["comforterOne", "comforterMany"],
  dog_bed: ["dogBedOne", "dogBedMany"],
  large_blanket: ["largeBlanketOne", "largeBlanketMany"],
};

/** "2 Comforters", "1 Dog bed" (Spanish: "2 edredones", "1 cama de perro"). */
export function specialtyLabel(item: Pick<SpecialtyItem, "kind" | "count" | "label">, locale: Locale = "en"): string {
  const keys = SPECIALTY_TEXT[item.kind] as [OrderTextKey, OrderTextKey] | undefined;
  const name = keys ? translator(locale, "order")(item.count === 1 ? keys[0] : keys[1]) : item.label;
  return `${item.count} ${name}`;
}

export type InvoiceLineOrder = {
  late_cancel_fee_cents: number;
  actual_bags: number | null;
  estimated_bags: number;
  per_bag_cents: number;
  delivery_fee_cents: number;
  specialty_items: unknown;
  rush_fee_cents: number;
  /** The Rush percent the order was booked at (missing on orders booked before it was stored: 25). */
  rush_pct?: number | null;
};

/** The 2-bag minimum, when a caller has no settings at hand. */
export const DEFAULT_MIN_BAGS = 2;

/**
 * Invoice line items from an order's stored prices: bags (fewer than the minimum read "2 bags (minimum)"),
 * each specialty item, and the rush fee. Orders booked before the minimum replaced the under-minimum fee keep
 * their fee line. A late cancel or no show invoice is the fee alone. The lines add up to the order total.
 */
export function invoiceLineItems(order: InvoiceLineOrder, locale: Locale = "en", minBags = DEFAULT_MIN_BAGS): { label: string; cents: number }[] {
  const t = translator(locale, "order");
  if (order.late_cancel_fee_cents > 0) return [{ label: t("lineLateCancel"), cents: order.late_cancel_fee_cents }];
  const bags = order.actual_bags ?? order.estimated_bags;
  // Legacy orders (with an under-minimum fee) billed the real count; every other order bills at least the minimum.
  const billed = order.delivery_fee_cents > 0 ? bags : billedBags(bags, minBags);
  const price = formatCents(order.per_bag_cents);
  const lines = [
    {
      label: billed > bags ? t("lineBagsMinimum", { count: billed, price }) : t(billed === 1 ? "lineBagsOne" : "lineBagsMany", { count: billed, price }),
      cents: billed * order.per_bag_cents,
    },
  ];
  if (order.delivery_fee_cents > 0) lines.push({ label: t("lineUnderMinimum"), cents: order.delivery_fee_cents });
  for (const item of readSpecialtyItems(order.specialty_items)) {
    lines.push({ label: t("lineSpecialty", { item: specialtyLabel(item, locale), price: formatCents(item.unit_cents) }), cents: item.count * item.unit_cents });
  }
  if (order.rush_fee_cents > 0) lines.push({ label: t("lineRush", { pct: orderRushPct(order) }), cents: order.rush_fee_cents });
  return lines;
}

/** Reads the booking form's rush field: a checked checkbox sends "yes" (also accepts on, true, 1). */
export function parseRush(value: unknown): boolean {
  const v = String(value ?? "").trim().toLowerCase();
  return v === "yes" || v === "on" || v === "true" || v === "1" || v.startsWith("rush");
}

/** Late cancel: flat fee, split between the Linen Concierge and the platform. */
export function priceLateCancel(feeCents: number, runnerCents: number) {
  return {
    totalCents: feeCents,
    runnerPayoutCents: runnerCents,
    platformFeeCents: feeCents - runnerCents,
  };
}

/**
 * Parses the marketing-site bag selection ("2 bags", "5 or more bags") or a plain number. Returns the estimated
 * bag count. An old "Under 2 bags" choice (from a page cached before that option was removed) reads as 1 bag,
 * which is billed as the 2-bag minimum.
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

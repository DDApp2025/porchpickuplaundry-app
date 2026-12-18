// Tips for Linen Concierges (LAUNCH_PLAN.md section 12): the rules that need no database or Stripe, so they can be
// unit tested. The Linen Concierge gets 100% of every tip; the platform takes no share and pays the card fee.

/** The preset choices, in cents. None is ever pre-selected. */
export const TIP_PRESETS_CENTS = [300, 500, 1000] as const;
/** "Other amount": $1.00 to $100.00. */
export const TIP_MIN_CENTS = 100;
export const TIP_MAX_CENTS = 10000;
/** Tipping opens when the order is delivered and stays open this long. */
export const TIP_WINDOW_DAYS = 7;

export type TipAmountError = "choose" | "invalid" | "below_min" | "above_max";
export type TipAmount = { ok: true; cents: number } | { ok: false; error: TipAmountError };

/** True for a whole number of cents from $1.00 to $100.00. */
export function isValidTipCents(cents: unknown): cents is number {
  return typeof cents === "number" && Number.isInteger(cents) && cents >= TIP_MIN_CENTS && cents <= TIP_MAX_CENTS;
}

/**
 * Dollars typed by the customer ("5", "5.50", "$7.25", or "5,50" as written in Spanish) to cents. Whole cents only:
 * more than two decimals is refused, never rounded, so the customer is charged exactly what they typed.
 */
export function parseDollars(input: string): number | null {
  const s = input.trim().replace(/^\$\s*/, "");
  const m = /^(\d{1,6})(?:[.,](\d{1,2}))?$/.exec(s);
  if (!m) return null;
  const cents = Number(m[1]) * 100 + (m[2] ? Number(m[2].padEnd(2, "0")) : 0);
  return Number.isSafeInteger(cents) ? cents : null;
}

/** Checks a range: $1.00 to $100.00. */
function inRange(cents: number): TipAmount {
  if (cents < TIP_MIN_CENTS) return { ok: false, error: "below_min" };
  if (cents > TIP_MAX_CENTS) return { ok: false, error: "above_max" };
  return { ok: true, cents };
}

/**
 * The tip the customer chose: a preset ("300", "500", "1000"), or "other" with the amount they typed.
 * Nothing chosen is an error: a tip is never added without the customer choosing it.
 */
export function parseTipChoice(choice: string | null | undefined, other: string | null | undefined): TipAmount {
  const c = (choice ?? "").trim();
  if (!c) return { ok: false, error: "choose" };
  if (c === "other") {
    if (!other?.trim()) return { ok: false, error: "choose" };
    const cents = parseDollars(other);
    return cents === null ? { ok: false, error: "invalid" } : inRange(cents);
  }
  const preset = TIP_PRESETS_CENTS.find((p) => String(p) === c);
  return preset ? { ok: true, cents: preset } : { ok: false, error: "invalid" };
}

/** An amount in cents passed between the tip pages (a hidden field or the link to Stripe Checkout). */
export function parseTipCents(value: string | null | undefined): TipAmount {
  const s = (value ?? "").trim();
  if (!s) return { ok: false, error: "choose" };
  if (!/^\d{1,7}$/.test(s)) return { ok: false, error: "invalid" };
  return inRange(Number(s));
}

export type TipWindow =
  /** Not delivered yet (or canceled): no tip box. */
  | { state: "not_yet" }
  | { state: "open"; closesAt: Date }
  | { state: "closed"; closedAt: Date };

/** Whether the order can be tipped now: from delivery, for TIP_WINDOW_DAYS days. */
export function tipWindow(order: { status: string; delivered_at: string | null }, now = new Date()): TipWindow {
  if ((order.status !== "delivered" && order.status !== "completed") || !order.delivered_at) return { state: "not_yet" };
  const closesAt = new Date(new Date(order.delivered_at).getTime() + TIP_WINDOW_DAYS * 24 * 3600_000);
  return now.getTime() < closesAt.getTime() ? { state: "open", closesAt } : { state: "closed", closedAt: closesAt };
}

/** Stripe transfer_group of a tip: never the order id, so the order's own transfer parts never see the tip transfer. */
export function tipTransferGroup(orderId: string): string {
  return `tip-${orderId}`;
}

/**
 * Idempotency key of a saved-card tip charge: one per order and try. A try is a new key only after the tip page
 * closed without payment (the saved card is offered again); a lost answer is looked up with the same key.
 */
export function tipChargeKey(orderId: string, attempt: number): string {
  return `tip-${orderId}-${attempt}`;
}

/** Idempotency key of the tip's transfer: a new key only after Stripe definitely refused the last try. */
export function tipTransferKey(tipId: string, attempts: number): string {
  return `tip-transfer-${tipId}-${attempts}`;
}

/** The amount of the tip transfer: the whole tip, once. Nothing when it was already sent. */
export function tipTransferAmount(tip: { amount_cents: number; transferred_cents: number; refunded_cents?: number }): number {
  if (tip.transferred_cents > 0) return 0;
  // A tip refunded to the customer at Stripe: only what the customer still paid is sent (nothing when fully refunded).
  return Math.max(0, tip.amount_cents - (tip.refunded_cents ?? 0));
}

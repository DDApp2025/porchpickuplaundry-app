import "server-only";
import { getStripe, isStripeConfigured } from "@/lib/stripe";

export type PaymentDetails = {
  /** "card" or "bank" (US bank account). */
  method: "card" | "bank";
  /** Card brand as Stripe names it (visa, mastercard, amex...), card payments only. */
  brand: string | null;
  last4: string | null;
  /** Stripe's own receipt page for this payment. */
  receiptUrl: string | null;
};

/**
 * Card or bank last four and Stripe's receipt link for a paid invoice's charge, read from Stripe.
 * Returns null when Stripe is not set up, the charge id is missing, or Stripe cannot be reached:
 * the receipt then shows without those two details rather than failing.
 */
export async function paymentDetails(chargeId: string | null): Promise<PaymentDetails | null> {
  if (!chargeId || !isStripeConfigured()) return null;
  try {
    const charge = await getStripe().charges.retrieve(chargeId);
    const pm = charge.payment_method_details;
    const bank = pm?.type === "us_bank_account";
    return {
      method: bank ? "bank" : "card",
      brand: bank ? null : (pm?.card?.brand ?? null),
      last4: bank ? (pm?.us_bank_account?.last4 ?? null) : (pm?.card?.last4 ?? null),
      receiptUrl: charge.receipt_url ?? null,
    };
  } catch (e) {
    console.error(`[receipt] charge ${chargeId}:`, e instanceof Error ? e.message : e);
    return null;
  }
}

const BRANDS: Record<string, string> = {
  visa: "Visa",
  mastercard: "Mastercard",
  amex: "American Express",
  discover: "Discover",
  diners: "Diners Club",
  jcb: "JCB",
  unionpay: "UnionPay",
};

export function brandName(brand: string | null): string | null {
  if (!brand) return null;
  return BRANDS[brand] ?? brand.charAt(0).toUpperCase() + brand.slice(1);
}

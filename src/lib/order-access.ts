import "server-only";
import { createHmac, timingSafeEqual } from "crypto";
import { env } from "@/lib/env";

/**
 * The customer's own access to one order (Robert, 2026-12-18): "any link a customer gets (receipt page buttons,
 * every customer email, the tracker) must carry the customer's own access and always open the customer's order page,
 * no matter who is signed in on the device."
 *
 * Every customer-facing order link carries `c`, an HMAC of the order id with a server-only secret. A valid `c` opens
 * the customer's view of that order (and its customer actions: pay, cancel, tip) whoever is signed in on the device:
 * nobody, an admin or a Linen Concierge. It never grants an admin or Linen Concierge page, and a token for one order
 * opens no other order. Like receipt links, it does not expire: it is only in the customer's own emails and pages.
 * The one exception kept from tips: the Linen Concierge who did the order cannot tip themselves (tipViewer).
 */
export function orderViewToken(orderId: string): string {
  return createHmac("sha256", env.supabaseServiceRoleKey).update(`order-view:${orderId}`).digest("hex").slice(0, 32);
}

export function orderViewTokenValid(orderId: string, token: string | null | undefined): boolean {
  if (!token || token.length !== 32 || !/^[0-9a-f]{32}$/.test(token)) return false;
  const a = Buffer.from(orderViewToken(orderId));
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** A path on this app (for example `/order/<id>` or `/order/<id>?paid=1#tip`) with the order's `c` added. */
export function withOrderToken(path: string, orderId: string): string {
  const hashAt = path.indexOf("#");
  const base = hashAt >= 0 ? path.slice(0, hashAt) : path;
  const hash = hashAt >= 0 ? path.slice(hashAt) : "";
  if (/[?&]c=/.test(base)) return path;
  return `${base}${base.includes("?") ? "&" : "?"}c=${orderViewToken(orderId)}${hash}`;
}

/** The customer's order page, full URL, carrying the order's access. Used in every customer email. */
export function customerOrderUrl(orderId: string, extra = ""): string {
  return `${env.appUrl}${withOrderToken(`/order/${orderId}${extra}`, orderId)}`;
}

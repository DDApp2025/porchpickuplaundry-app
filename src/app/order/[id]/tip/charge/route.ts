import { NextResponse, type NextRequest } from "next/server";
import { orderViewTokenValid, withOrderToken } from "@/lib/order-access";
import { getLocale } from "@/i18n/server";
import { isSameOriginPost } from "@/lib/same-origin";
import { createServiceClient } from "@/lib/supabase/service";
import { parseTipCents } from "@/lib/tip-logic";
import { canTip, openTipCheckout, tipAccessQuery, tipReceiptPageUrl, tipWithSavedCard } from "@/lib/tips";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The Confirm button of the tip page (a plain form post): tips the chosen amount on the card on file, once.
 * One tip per order: a double click, a second tab or a retry gets the tip that is already there, never a second
 * charge (unique row per order, one idempotency key per order). Then:
 *   paid: the order page ("You tipped $X. Thank you."), or the tip's receipt for a customer who is not signed in;
 *   refused: back to the tip page, which offers another card through Stripe Checkout;
 *   no card on file: straight to Stripe Checkout (openTipCheckout, as the "different card" form does).
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isSameOriginPost(request)) return new NextResponse("Forbidden", { status: 403 });
  if (!UUID.test(id)) return new NextResponse("Not found", { status: 404 });

  const form = await request.formData();
  const rawC = String(form.get("c") ?? "");
  const access = {
    payment: String(form.get("payment") ?? "") || null,
    k: String(form.get("k") ?? "") || null,
    // The customer's own order access (c), kept from their link.
    c: orderViewTokenValid(id, rawC) ? rawC : null,
  };
  const accessQuery = tipAccessQuery(access);
  const go = (path: string) => NextResponse.redirect(new URL(path, request.nextUrl.origin), 303);
  const amount = parseTipCents(String(form.get("amount_cents") ?? ""));
  const tipPage = (extra = "") => go(`/order/${id}/tip?amount=${amount.ok ? amount.cents : String(form.get("amount_cents") ?? "")}${extra}${accessQuery}`);

  const { data: order } = await createServiceClient().from("orders").select("*").eq("id", id).maybeSingle();
  if (!order) return new NextResponse("Not found", { status: 404 });
  if (!(await canTip(order, access))) return tipPage();
  if (!amount.ok) return tipPage();

  try {
    const result = await tipWithSavedCard(order, amount.cents);
    switch (result.status) {
      case "tipped":
      case "already":
        // By the email's tipping code: the tip's receipt (needs no sign-in). Otherwise the order page, keeping the
        // customer's own access (c) when the page was opened by their link.
        if (access.payment && access.k) return go(tipReceiptPageUrl(order.id, result.tip.id).replace(/^https?:\/\/[^/]+/, ""));
        return go(access.c ? withOrderToken(`/order/${order.id}?tipped=1#tip`, order.id) : `/order/${order.id}?tipped=1#tip`);
      case "failed":
        return tipPage("&error=card_failed");
      case "processing":
        return tipPage("&error=processing");
      case "no_card": {
        // No card on file: straight to a Stripe payment page for the tip.
        const page = await openTipCheckout(order, amount.cents, await getLocale(), access);
        if (page.kind === "redirect") return NextResponse.redirect(page.url, 303);
        if (page.kind === "already") return go(access.c ? withOrderToken(`/order/${order.id}?tipped=1#tip`, order.id) : `/order/${order.id}?tipped=1#tip`);
        return tipPage(page.kind === "processing" ? "&error=processing" : "");
      }
      default:
        return tipPage();
    }
  } catch (e) {
    console.error(`[tip] order ${id}:`, e instanceof Error ? e.message : e);
    return tipPage("&error=generic");
  }
}

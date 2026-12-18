import { NextResponse, type NextRequest } from "next/server";
import { orderViewTokenValid, withOrderToken } from "@/lib/order-access";
import { getLocale } from "@/i18n/server";
import { translator } from "@/i18n/translate";
import { payTargetForOrder } from "@/lib/checkout";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The Pay link in emails and on the order page. Opens Stripe Checkout for the order's unpaid invoice,
 * reusing the stored session while it is open and making a new one when it has expired.
 * Anyone holding the link may pay (it carries the order's random id, and paying someone's invoice is
 * harmless), so customers can pay straight from the email without signing in first.
 * Stripe Checkout and any message opens in the language of the person pressing Pay (the site's current language).
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return new NextResponse(translator(await getLocale(), "order")("notFound"), { status: 404 });
  // Back to the order page, keeping the customer's own access (c) when the Pay link carried it.
  const c = request.nextUrl.searchParams.get("c");
  const keep = orderViewTokenValid(id, c);
  const back = (query: string) =>
    NextResponse.redirect(new URL(keep ? withOrderToken(`/order/${id}${query}`, id) : `/order/${id}${query}`, request.nextUrl.origin), 303);
  const locale = await getLocale();
  try {
    const target = await payTargetForOrder(id, locale);
    if (target.kind === "redirect") return NextResponse.redirect(target.url, 303);
    if (target.kind === "already_paid") return back("?paid=1");
    return back(`?error=${encodeURIComponent(target.message)}`);
  } catch (e) {
    console.error(`[pay] order ${id}:`, e instanceof Error ? e.message : e);
    return back(`?error=${encodeURIComponent(translator(locale, "order")("payOpenFailed"))}`);
  }
}

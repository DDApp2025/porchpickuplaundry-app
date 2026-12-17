import { NextResponse, type NextRequest } from "next/server";
import { checkoutTargetForOrder } from "@/lib/checkout";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The Pay link in emails and on the order page. Opens Stripe Checkout for the order's unpaid invoice,
 * reusing the stored session while it is open and making a new one when it has expired.
 * Anyone holding the link may pay (it carries the order's random id, and paying someone's invoice is
 * harmless), so customers can pay straight from the email without signing in first.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return new NextResponse("Not found", { status: 404 });
  const back = (query: string) => NextResponse.redirect(new URL(`/order/${id}${query}`, request.nextUrl.origin), 303);
  try {
    const target = await checkoutTargetForOrder(id);
    if (target.kind === "redirect") return NextResponse.redirect(target.url, 303);
    if (target.kind === "already_paid") return back("?paid=1");
    return back(`?error=${encodeURIComponent(target.message)}`);
  } catch (e) {
    console.error(`[pay] order ${id}:`, e instanceof Error ? e.message : e);
    return back(`?error=${encodeURIComponent("We could not open the payment page. Please try again in a minute.")}`);
  }
}

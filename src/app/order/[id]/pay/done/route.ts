import { NextResponse, type NextRequest } from "next/server";
import { withOrderToken } from "@/lib/order-access";
import { getLocale } from "@/i18n/server";
import { translator } from "@/i18n/translate";
import { createServiceClient } from "@/lib/supabase/service";
import { syncCheckoutSession } from "@/lib/stripe-webhook";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Stripe Checkout's success URL. Records the payment right away if Stripe says the session is paid (a backup
 * for a late webhook), then shows the order page with a thank-you note.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return new NextResponse(translator(await getLocale(), "order")("notFound"), { status: 404 });
  const sessionId = request.nextUrl.searchParams.get("session_id") ?? "";
  // The payer of this order's own Checkout session gets the customer's access (c) back, like the receipt page.
  let payer = false;
  if (/^cs_[A-Za-z0-9_]+$/.test(sessionId)) {
    try {
      // Only sessions made for this order's invoice.
      const { data: invoice } = await createServiceClient().from("invoices").select("id").eq("order_id", id).maybeSingle();
      if (invoice) payer = (await syncCheckoutSession(sessionId, invoice.id)) !== "none";
    } catch (e) {
      console.error(`[pay/done] order ${id}:`, e instanceof Error ? e.message : e);
    }
  }
  const back = `/order/${id}?paid=1`;
  return NextResponse.redirect(new URL(payer ? withOrderToken(back, id) : back, request.nextUrl.origin), 303);
}

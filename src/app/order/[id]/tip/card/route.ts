import { NextResponse, type NextRequest } from "next/server";
import { getLocale } from "@/i18n/server";
import { createServiceClient } from "@/lib/supabase/service";
import { parseTipCents } from "@/lib/tip-logic";
import { canTip, loadTip, openTipCheckout, tipAccessQuery, tipReceiptPageUrl } from "@/lib/tips";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * "Pay the tip with a different card": opens Stripe Checkout (card only) for the tip, after the card on file failed
 * or when the order has none. Nothing is charged here; the one-tip rule holds (openTipCheckout).
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return new NextResponse("Not found", { status: 404 });
  const sp = request.nextUrl.searchParams;
  const access = { payment: sp.get("payment"), t: sp.get("t") };
  const accessQuery = tipAccessQuery(access);
  const go = (path: string) => NextResponse.redirect(new URL(path, request.nextUrl.origin), 303);
  const amount = parseTipCents(sp.get("amount"));
  const tipPage = (extra = "") => go(`/order/${id}/tip?amount=${encodeURIComponent(sp.get("amount") ?? "")}${extra}${accessQuery}`);

  const { data: order } = await createServiceClient().from("orders").select("*").eq("id", id).maybeSingle();
  if (!order) return new NextResponse("Not found", { status: 404 });
  if (!(await canTip(order, access)) || !amount.ok) return tipPage();
  try {
    const result = await openTipCheckout(order, amount.cents, await getLocale(), access);
    if (result.kind === "redirect") return NextResponse.redirect(result.url, 303);
    if (result.kind === "already") {
      const tip = await loadTip(order.id);
      if (tip && access.payment && access.t) return go(tipReceiptPageUrl(order.id, tip.id).replace(/^https?:\/\/[^/]+/, ""));
      return go(`/order/${order.id}?tipped=1#tip`);
    }
    if (result.kind === "processing") return tipPage("&error=processing");
    return tipPage();
  } catch (e) {
    console.error(`[tip card] order ${id}:`, e instanceof Error ? e.message : e);
    return tipPage("&error=generic");
  }
}

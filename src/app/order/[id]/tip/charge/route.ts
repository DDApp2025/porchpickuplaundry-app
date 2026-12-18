import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { createServiceClient } from "@/lib/supabase/service";
import { parseTipCents } from "@/lib/tip-logic";
import { canTip, tipAccessQuery, tipReceiptPageUrl, tipWithSavedCard } from "@/lib/tips";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function originOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/**
 * The Confirm button of the tip page (a plain form post): tips the chosen amount on the card on file, once.
 * One tip per order: a double click, a second tab or a retry gets the tip that is already there, never a second
 * charge (unique row per order, one idempotency key per order). Then:
 *   paid: the order page ("You tipped $X. Thank you."), or the tip's receipt for a customer who is not signed in;
 *   refused: back to the tip page, which offers another card through Stripe Checkout;
 *   no card on file: straight to Stripe Checkout.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const own = new Set([request.nextUrl.origin, env.appUrl]);
  const origin = request.headers.get("origin") ?? originOf(request.headers.get("referer"));
  if (!origin || !own.has(origin)) return new NextResponse("Forbidden", { status: 403 });
  if (!UUID.test(id)) return new NextResponse("Not found", { status: 404 });

  const form = await request.formData();
  const access = { payment: String(form.get("payment") ?? "") || null, t: String(form.get("t") ?? "") || null };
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
        return access.payment && access.t ? go(tipReceiptPageUrl(order.id, result.tip.id).replace(/^https?:\/\/[^/]+/, "")) : go(`/order/${order.id}?tipped=1#tip`);
      case "failed":
        return tipPage("&error=card_failed");
      case "processing":
        return tipPage("&error=processing");
      case "no_card":
        return go(`/order/${order.id}/tip/card?amount=${amount.cents}${accessQuery}`);
      default:
        return tipPage();
    }
  } catch (e) {
    console.error(`[tip] order ${id}:`, e instanceof Error ? e.message : e);
    return tipPage("&error=generic");
  }
}

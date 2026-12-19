import { notFound } from "next/navigation";
import { BrandShell } from "@/components/brand-shell";
import { getLocaleForOrder, getT } from "@/i18n/server";
import { translator } from "@/i18n/translate";
import { env } from "@/lib/env";
import { orderViewTokenValid, withOrderToken } from "@/lib/order-access";
import { orderNumber } from "@/lib/orders";
import { bookingChargeCents } from "@/lib/payments";
import { formatCents } from "@/lib/pricing";
import { getSettings } from "@/lib/settings";
import { createServiceClient } from "@/lib/supabase/service";

export async function generateMetadata() {
  const t = await getT("order");
  return { title: t("checkoutCanceledTitle") };
}
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Where Stripe Checkout sends a customer who leaves the booking payment: the booking is not confirmed yet. */
export default async function CheckoutCanceledPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ c?: string }>;
}) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  // Stripe returns here with the customer's own access (c): the buttons keep it, so they open the customer's pages.
  const { c } = await searchParams;
  const keep = (path: string) => (orderViewTokenValid(id, c) ? withOrderToken(path, id) : path);
  const { data: order } = await createServiceClient().from("orders").select("id, status, rush, per_bag_cents, language").eq("id", id).maybeSingle();
  if (!order) notFound();
  const t = translator(await getLocaleForOrder(order.language), "order");
  const waiting = order.status === "awaiting_payment";
  const amount = formatCents(bookingChargeCents(await getSettings(), order.rush, order));
  return (
    <BrandShell>
      <div className="mx-auto max-w-xl card mt-6 space-y-4" data-testid="checkout-canceled">
        <p className="text-gold uppercase tracking-[0.2em] text-xs font-semibold">{t("orderLabel", { number: orderNumber(order.id) })}</p>
        <h1 className="text-3xl text-navy">{waiting ? t("checkoutCanceledTitle") : t("publicTitle")}</h1>
        <p className="text-muted">{waiting ? t("checkoutCanceledBody", { amount }) : t("checkoutCanceledGone")}</p>
        {waiting ? (
          <p className="text-sm text-muted" data-testid="bag-definition">
            {translator(await getLocaleForOrder(order.language), "common")("bagDef")}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-3">
          {waiting ? (
            <a className="btn btn-gold" href={keep(`/order/${order.id}/pay`)} data-testid="checkout-retry">
              {t("checkoutCanceledPay")}
            </a>
          ) : (
            <a className="btn btn-primary" href={keep(`/order/${order.id}`)}>
              {t("receiptViewOrder")}
            </a>
          )}
          <a className="btn btn-outline" href={env.marketingUrl}>
            {t("receiptBackSite")}
          </a>
        </div>
      </div>
    </BrandShell>
  );
}

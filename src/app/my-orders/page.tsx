import Link from "next/link";
import { withOrderToken } from "@/lib/order-access";
import { BrandShell } from "@/components/brand-shell";
import { StatusBadge } from "@/components/status-badge";
import { getLocale, getT } from "@/i18n/server";
import { pageMetadata } from "@/lib/seo";
import { LINK_TTL_MINUTES } from "@/lib/auth/links";
import { getCurrentUser } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { formatDate } from "@/lib/format";
import { orderNumber } from "@/lib/orders";
import { formatCents } from "@/lib/pricing";
import { createServiceClient } from "@/lib/supabase/service";
import { ilikeExact } from "@/lib/ilike";
import { MyOrdersRequestForm } from "./request-form";

export async function generateMetadata() {
  const t = await getT("myOrders");
  const tm = await getT("meta");
  return pageMetadata({ path: "/my-orders", title: t("metaTitle"), description: tm("myOrdersDescription"), locale: await getLocale() });
}
export const dynamic = "force-dynamic";

/**
 * "My order" (Robert, 2026-12-18): a customer enters their email, gets a sign-in link, and sees their orders.
 * Signed in, the orders booked with the signed-in email are listed, newest first, each linking to its order page.
 */
export default async function MyOrdersPage() {
  const t = await getT("myOrders");
  const locale = await getLocale();
  const user = await getCurrentUser();
  const marketingHost = env.marketingUrl.replace(/^https?:\/\//, "");

  if (!user?.email) {
    return (
      <BrandShell siteLinks>
        <div className="mx-auto max-w-xl card mt-6 space-y-4" data-testid="my-orders-signed-out">
          <h1 className="text-3xl text-navy">{t("title")}</h1>
          <p className="text-muted">{t("intro")}</p>
          <MyOrdersRequestForm ttlMinutes={LINK_TTL_MINUTES.customer} />
        </div>
      </BrandShell>
    );
  }

  const { data: orders } = await createServiceClient()
    .from("orders")
    .select("id, status, pickup_date, total_cents, created_at")
    .ilike("email", ilikeExact(user.email.toLowerCase()))
    .order("created_at", { ascending: false })
    .limit(100);
  const list = orders ?? [];

  return (
    <BrandShell siteLinks>
      <div className="mx-auto max-w-2xl mt-6 space-y-4" data-testid="my-orders-list-page">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-3xl text-navy">{t("title")}</h1>
          <form method="post" action="/auth/signout">
            <button type="submit" className="text-sm text-navy underline" data-testid="my-orders-sign-out">
              {t("signOut")}
            </button>
          </form>
        </div>
        <p className="text-sm text-muted" data-testid="my-orders-signed-in-as">
          {t("signedInAs", { email: user.email })}
        </p>
        {list.length === 0 ? (
          <div className="card space-y-2" data-testid="my-orders-none">
            <p>{t("none")}</p>
            <p className="text-sm text-muted">
              {t("bookLine")}{" "}
              <a className="text-navy underline" href={env.marketingUrl}>
                {marketingHost}
              </a>
            </p>
          </div>
        ) : (
          <section aria-labelledby="my-orders-list-title" className="space-y-3">
            <h2 id="my-orders-list-title" className="sr-only">
              {t("listTitle")}
            </h2>
            <ul className="space-y-3" data-testid="my-orders-list">
              {list.map((o) => (
                <li key={o.id} className="card flex flex-wrap items-center justify-between gap-3" data-testid={`my-order-${o.id}`}>
                  <div className="space-y-1">
                    <p className="font-semibold text-navy">{t("orderLabel", { number: orderNumber(o.id) })}</p>
                    <p className="text-sm text-muted">{t("pickup", { date: formatDate(o.pickup_date, locale) })}</p>
                    {o.total_cents > 0 ? <p className="text-sm">{t("total", { amount: formatCents(o.total_cents) })}</p> : null}
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusBadge status={o.status} />
                    <Link className="btn btn-outline" href={withOrderToken(`/order/${o.id}`, o.id)} data-testid="my-order-view">
                      {t("view")}
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </BrandShell>
  );
}

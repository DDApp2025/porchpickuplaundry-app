import { BrandShell } from "@/components/brand-shell";
import { getLocale, getT } from "@/i18n/server";
import { pageMetadata } from "@/lib/seo";
import { env } from "@/lib/env";

export async function generateMetadata() {
  const t = await getT("booking");
  const tm = await getT("meta");
  return pageMetadata({ path: "/booking-blocked", title: t("blockedTitle"), description: tm("description"), locale: await getLocale(), index: false });
}
export const dynamic = "force-dynamic";

/**
 * Where a plain (no script) booking form post lands when the email has an unpaid balance on an earlier order.
 * Says nothing about that order (anyone can type an email): the Pay link was emailed to that address.
 */
export default async function BookingBlockedPage() {
  const t = await getT("booking");
  return (
    <BrandShell>
      <div className="mx-auto max-w-xl card mt-6 space-y-4" data-testid="booking-blocked">
        <h1 className="text-3xl text-navy">{t("blockedTitle")}</h1>
        <p className="text-muted">{t("blockedUnpaid")}</p>
        <a className="btn btn-outline" href={env.marketingUrl}>
          {t("backToSite")}
        </a>
      </div>
    </BrandShell>
  );
}

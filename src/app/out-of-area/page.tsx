import { BrandShell } from "@/components/brand-shell";
import { WaitlistForm } from "@/components/waitlist-form";
import { getLocale, getT } from "@/i18n/server";
import { pageMetadata } from "@/lib/seo";
import { env } from "@/lib/env";
import { normalizeZip } from "@/lib/service-areas";

export async function generateMetadata() {
  const t = await getT("booking");
  const tm = await getT("meta");
  return pageMetadata({ path: "/out-of-area", title: t("outOfArea"), description: tm("description"), locale: await getLocale(), index: false });
}
export const dynamic = "force-dynamic";

/**
 * Where a plain (no script) booking form post lands when the ZIP is outside the service area: nothing was
 * booked or charged, and the waitlist takes the visitor's name, email and ZIP (POST /api/waitlist).
 */
export default async function OutOfAreaPage({ searchParams }: { searchParams: Promise<{ zip?: string; joined?: string; error?: string; lang?: string }> }) {
  const q = await searchParams;
  const t = await getT("booking");
  const zip = normalizeZip(q.zip ?? "");
  const lang = q.lang === "es" ? "es" : "en";
  return (
    <BrandShell>
      <div className="mx-auto max-w-xl card mt-6 space-y-4" data-testid="out-of-area">
        <h1 className="text-3xl text-navy">{t("outOfArea")}</h1>
        <p className="text-muted">{zip ? t("outOfAreaBody", { zip }) : t("outOfAreaBodyNoZip")}</p>
        <WaitlistForm source="out_of_area" zip={zip} lang={lang} joined={Boolean(q.joined)} error={Boolean(q.error)} />
        <a className="btn btn-outline" href={env.marketingUrl}>
          {t("backToSite")}
        </a>
      </div>
    </BrandShell>
  );
}

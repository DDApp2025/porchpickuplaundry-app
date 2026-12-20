import Link from "next/link";
import { BrandShell } from "@/components/brand-shell";
import { getLocale, getT } from "@/i18n/server";
import { pageMetadata } from "@/lib/seo";

export async function generateMetadata() {
  const t = await getT("apply");
  const tm = await getT("meta");
  return pageMetadata({ path: "/apply/thanks", title: t("thanksTitle"), description: tm("description"), locale: await getLocale(), index: false });
}

export default async function ThanksPage() {
  const t = await getT("apply");
  return (
    <BrandShell badge="CONCIERGE">
      <div className="mx-auto max-w-xl card text-center mt-6">
        <h1 className="text-3xl text-navy mb-3">{t("thanksTitle")}</h1>
        <p className="text-muted mb-2">{t("thanksSent")}</p>
        <p className="text-muted mb-6">{t("thanksBody")}</p>
        <Link href="/" className="btn btn-outline">
          {t("backHome")}
        </Link>
      </div>
    </BrandShell>
  );
}

import Link from "next/link";
import { BrandShell } from "@/components/brand-shell";
import { getLocale, getT } from "@/i18n/server";
import { pageMetadata } from "@/lib/seo";

export async function generateMetadata() {
  const t = await getT("apply");
  const tm = await getT("meta");
  return pageMetadata({ path: "/apply/started", title: t("startedTitle"), description: tm("description"), locale: await getLocale(), index: false });
}

/** Shown when someone starts an application with an email that already has an unfinished one: the link was emailed again. */
export default async function StartedPage() {
  const t = await getT("apply");
  return (
    <BrandShell badge="CONCIERGE">
      <div className="mx-auto max-w-xl card text-center mt-6" data-testid="apply-started">
        <h1 className="text-3xl text-navy mb-3">{t("startedTitle")}</h1>
        <p className="text-muted mb-6">{t("startedBody")}</p>
        <Link href="/" className="btn btn-outline">
          {t("backHome")}
        </Link>
      </div>
    </BrandShell>
  );
}

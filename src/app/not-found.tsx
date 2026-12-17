import Link from "next/link";
import { BrandShell } from "@/components/brand-shell";
import { getT } from "@/i18n/server";
import { env } from "@/lib/env";

export async function generateMetadata() {
  const t = await getT("auth");
  return { title: t("notFoundTitle") };
}

export default async function NotFound() {
  const t = await getT("auth");
  return (
    <BrandShell>
      <div className="mx-auto max-w-xl card text-center mt-8">
        <p className="text-gold uppercase tracking-[0.2em] text-xs font-semibold mb-2">404</p>
        <h1 className="text-3xl text-navy mb-3">{t("notFoundHeading")}</h1>
        <p className="text-muted mb-6">{t("notFoundBody")}</p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Link href="/" className="btn btn-primary">
            {t("goHome")}
          </Link>
          <a href={`${env.marketingUrl}/#get-started`} className="btn btn-outline">
            {t("schedulePickup")}
          </a>
        </div>
      </div>
    </BrandShell>
  );
}

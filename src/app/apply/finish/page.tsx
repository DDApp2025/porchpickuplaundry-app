import Link from "next/link";
import { redirect } from "next/navigation";
import { BrandShell } from "@/components/brand-shell";
import { getLocale, getT } from "@/i18n/server";
import { applicationTokenValid } from "@/lib/application-access";
import { isApplicationStarted } from "@/lib/application-steps";
import { homeZipOf } from "@/lib/distance";
import { firstName } from "@/lib/runners";
import { pageMetadata } from "@/lib/seo";
import { createServiceClient } from "@/lib/supabase/service";
import { FinishForm } from "./finish-form";

export async function generateMetadata() {
  const t = await getT("apply");
  const tm = await getT("meta");
  return pageMetadata({ path: "/apply/finish", title: t("finishTitle"), description: tm("description"), locale: await getLocale(), index: false });
}
export const dynamic = "force-dynamic";

/**
 * Step 2 of the two-step Linen Concierge application (LAUNCH_PLAN.md section 18). Opened only by the applicant's
 * own link (`r` and `c`, src/lib/application-access.ts), from step 1 or from the emails. Two short screens
 * (finish-form.tsx): home and travel distance, then photos, a reference and the agreements.
 */
export default async function FinishPage({ searchParams }: { searchParams: Promise<{ r?: string; c?: string }> }) {
  const { r, c } = await searchParams;
  const t = await getT("apply");

  const row = applicationTokenValid(r, c)
    ? (await createServiceClient().from("runners").select("id, name, email, phone, status, home_address, agreements").eq("id", r!).maybeSingle()).data
    : null;

  // Already finished: the same place a finished application lands.
  if (row && !isApplicationStarted(row.agreements) && row.status === "pending") redirect("/apply/thanks");

  if (!row || row.status !== "needs_info" || !isApplicationStarted(row.agreements)) {
    return (
      <BrandShell badge="CONCIERGE">
        <div className="mx-auto max-w-xl card text-center mt-6" data-testid="finish-invalid">
          <h1 className="text-3xl text-navy mb-3">{t("finishInvalidTitle")}</h1>
          <p className="text-muted mb-6">{t("finishInvalidBody")}</p>
          <Link href="/apply" className="btn btn-outline">
            {t("finishInvalidCta")}
          </Link>
        </div>
      </BrandShell>
    );
  }

  return (
    <BrandShell badge="CONCIERGE">
      <div className="mx-auto max-w-xl mt-6">
        <h1 className="text-3xl text-navy mb-2">{t("finishTitle")}</h1>
        <p className="text-muted mb-6">{t("finishIntro", { name: firstName(row.name) })}</p>
        <FinishForm rid={row.id} c={c!} zip={homeZipOf(row.home_address) ?? ""} />
      </div>
    </BrandShell>
  );
}

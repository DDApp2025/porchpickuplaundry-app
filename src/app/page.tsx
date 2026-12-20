import Link from "next/link";
import { BrandShell } from "@/components/brand-shell";
import { BenefitCards, NeedsList, RunnerHero, RunnerSignInLink, StepsList } from "@/components/runner-pitch";
import { env } from "@/lib/env";
import { runnerPitchNumbers } from "@/lib/runner-pitch";
import { getSettings } from "@/lib/settings";
import { getLocale, getT } from "@/i18n/server";
import { pageMetadata } from "@/lib/seo";

// Home page: an advertisement for prospective Linen Concierges (copy from LAUNCH_PLAN.md Part A item 1).
// Customers book on the marketing site; admins sign in at /admin/login (not linked here).
// Numbers come from settings, so they follow any price or fee change.

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const tm = await getT("meta");
  const { runnerPct } = runnerPitchNumbers(await getSettings());
  return pageMetadata({ path: "/", title: tm("homeTitle"), description: tm("homeDescription", { pct: runnerPct }), locale: await getLocale() });
}

export default async function Home() {
  const settings = await getSettings();
  const n = runnerPitchNumbers(settings);
  const marketingHost = env.marketingUrl.replace(/^https?:\/\//, "");
  const t = await getT("home");
  const tp = await getT("pitch");

  return (
    <BrandShell siteLinks hero={<RunnerHero n={n} applyHref="/apply" />}>
      <div className="mx-auto max-w-5xl space-y-10 py-4">
        <p className="text-center text-sm">
          {t("alreadyRunner")} <RunnerSignInLink />
        </p>

        <section aria-labelledby="why">
          <h2 id="why" className="text-3xl text-navy mb-5 text-center">
            {t("whyTitle")}
          </h2>
          <BenefitCards n={n} />
        </section>

        <div className="grid gap-5 md:grid-cols-3">
          <section className="card" aria-labelledby="how-it-works">
            <h2 id="how-it-works" className="text-2xl text-navy mb-4">
              {t("howTitle")}
            </h2>
            <StepsList />
            <p className="mt-4 text-sm text-muted">
              {t("howDetail")}
            </p>
          </section>

          <section className="card" aria-labelledby="what-you-need">
            <h2 id="what-you-need" className="text-2xl text-navy mb-4">
              {t("needTitle")}
            </h2>
            <NeedsList />
          </section>

          <section className="card" aria-labelledby="how-pay-works">
            <h2 id="how-pay-works" className="text-2xl text-navy mb-4">
              {t("payTitle")}
            </h2>
            <p className="text-sm mb-2 font-medium">{t("payKeep", { pct: n.runnerPct })}</p>
            <p className="text-sm text-muted">{t("payHow")}</p>
          </section>
        </div>

        <div className="text-center">
          <Link href="/apply" className="btn btn-gold btn-lg">
            {tp("applyNow")}
          </Link>
          <p className="mt-3 text-sm text-muted">{tp("smallLine")}</p>
        </div>

        <p className="text-center text-sm text-muted">
          {t("customerLine")}{" "}
          <a href={env.marketingUrl} className="text-navy underline">
            {marketingHost}
          </a>
        </p>
      </div>
    </BrandShell>
  );
}

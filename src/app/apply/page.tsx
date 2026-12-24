import { BrandShell } from "@/components/brand-shell";
import { benefits, NeedsList, RunnerHero } from "@/components/runner-pitch";
import { runnerPitchNumbers } from "@/lib/runner-pitch";
import { getSettings } from "@/lib/settings";
import { ApplyForm } from "./apply-form";
import { StartForm } from "./start-form";
import { getLocale, getT } from "@/i18n/server";
import { pageMetadata } from "@/lib/seo";

export async function generateMetadata() {
  const t = await getT("apply");
  const tm = await getT("meta");
  const { runnerPct } = runnerPitchNumbers(await getSettings());
  return pageMetadata({ path: "/apply", title: t("metaTitle"), description: tm("applyDescription", { pct: runnerPct }), locale: await getLocale() });
}
export const dynamic = "force-dynamic";

/**
 * The Linen Concierge application. Two steps (LAUNCH_PLAN.md section 18): this page is step 1, a one minute form
 * placed right under the headline so a phone visitor reaches it first; step 2 is /apply/finish. The whole
 * application on one page is still here at /apply?full=1.
 */
export default async function ApplyPage({ searchParams }: { searchParams: Promise<{ full?: string }> }) {
  const { full } = await searchParams;
  const onePage = full === "1";
  const settings = await getSettings();
  const n = runnerPitchNumbers(settings);
  const tp = await getT("pitch");
  const t = await getT("apply");
  const th = await getT("home");

  const pitch = (
    <>
      <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2 mb-8 text-sm" aria-label={t("benefitsLabel")}>
        {benefits(n, tp).map((b) => (
          <li key={b.title} className="flex gap-2">
            <span className="text-gold font-semibold" aria-hidden="true">
              &#10003;
            </span>
            <span>
              <strong className="text-navy">{b.title}</strong> <span className="text-muted">{b.body}</span>
            </span>
          </li>
        ))}
      </ul>
      <section className="card mb-8" data-testid="apply-needs">
        <h2 className="text-xl text-navy mb-3">{th("needTitle")}</h2>
        <NeedsList />
      </section>
    </>
  );

  return (
    <BrandShell badge="CONCIERGE" hero={<RunnerHero n={n} applyHref="#application" compact />}>
      <div className="mx-auto max-w-3xl">
        {onePage ? pitch : null}
        <h2 id="application" className="text-3xl text-navy mb-2 scroll-mt-4">
          {t("heading")}
        </h2>
        {onePage ? (
          <>
            <p className="text-muted mb-6">{t("intro")}</p>
            <ApplyForm runnerPct={n.runnerPct} />
          </>
        ) : (
          <>
            <p className="text-muted mb-4">{t("startIntro")}</p>
            <div className="mb-10">
              <StartForm />
            </div>
            {pitch}
          </>
        )}
      </div>
    </BrandShell>
  );
}

import { BrandShell } from "@/components/brand-shell";
import { benefits, NeedsList, RunnerHero } from "@/components/runner-pitch";
import { runnerPitchNumbers } from "@/lib/runner-pitch";
import { getSettings } from "@/lib/settings";
import { ApplyForm } from "./apply-form";
import { getLocale, getT } from "@/i18n/server";
import { pageMetadata } from "@/lib/seo";

export async function generateMetadata() {
  const t = await getT("apply");
  const tm = await getT("meta");
  const { runnerPct } = runnerPitchNumbers(await getSettings());
  return pageMetadata({ path: "/apply", title: t("metaTitle"), description: tm("applyDescription", { pct: runnerPct }), locale: await getLocale() });
}
export const dynamic = "force-dynamic";

export default async function ApplyPage() {
  const settings = await getSettings();
  const n = runnerPitchNumbers(settings);
  const tp = await getT("pitch");
  const t = await getT("apply");
  const th = await getT("home");

  return (
    <BrandShell badge="CONCIERGE" hero={<RunnerHero n={n} applyHref="#application" compact />}>
      <div className="mx-auto max-w-3xl">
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
        <h2 id="application" className="text-3xl text-navy mb-2 scroll-mt-4">
          {t("heading")}
        </h2>
        <p className="text-muted mb-6">{t("intro")}</p>
        <ApplyForm runnerPct={n.runnerPct} />
      </div>
    </BrandShell>
  );
}

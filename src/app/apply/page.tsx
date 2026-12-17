import { BrandShell } from "@/components/brand-shell";
import { benefits, RunnerHero } from "@/components/runner-pitch";
import { runnerPitchNumbers } from "@/lib/runner-pitch";
import { AREA_NAMES, groupZipsByArea } from "@/lib/service-areas";
import { getSettings } from "@/lib/settings";
import { ApplyForm } from "./apply-form";
import { getT } from "@/i18n/server";

export const metadata = { title: "Become a Runner" };
export const dynamic = "force-dynamic";

export default async function ApplyPage() {
  const settings = await getSettings();
  const groups = groupZipsByArea(settings.service_area_zips);
  const areas = AREA_NAMES.map((name) => ({ name, zipCount: groups[name].length })).filter((a) => a.zipCount > 0);
  const n = runnerPitchNumbers(settings);
  const tp = await getT("pitch");

  return (
    <BrandShell badge="RUNNER" hero={<RunnerHero n={n} applyHref="#application" compact />}>
      <div className="mx-auto max-w-3xl">
        <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2 mb-8 text-sm" aria-label="Why Runners like it">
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
        <h2 id="application" className="text-3xl text-navy mb-2 scroll-mt-4">
          Your application
        </h2>
        <p className="text-muted mb-6">
          Have your driver&apos;s license, vehicle registration, insurance card and a photo of your washer and dryer ready. We review your application within
          2 business days.
        </p>
        <ApplyForm areas={areas} runnerPct={n.runnerPct} />
      </div>
    </BrandShell>
  );
}

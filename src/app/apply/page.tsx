import { BrandShell } from "@/components/brand-shell";
import { AREA_NAMES, groupZipsByArea } from "@/lib/service-areas";
import { getSettings } from "@/lib/settings";
import { ApplyForm } from "./apply-form";

export const metadata = { title: "Become a Runner" };
export const dynamic = "force-dynamic";

export default async function ApplyPage() {
  const settings = await getSettings();
  const groups = groupZipsByArea(settings.service_area_zips);
  const areas = AREA_NAMES.map((name) => ({ name, zipCount: groups[name].length })).filter((a) => a.zipCount > 0);

  return (
    <BrandShell badge="RUNNER">
      <div className="mx-auto max-w-3xl">
        <p className="text-gold uppercase tracking-[0.2em] text-xs font-semibold mb-2">Become a Runner</p>
        <h1 className="text-3xl sm:text-4xl text-navy mb-3">Earn on your schedule, from home.</h1>
        <p className="text-muted mb-6">
          Runners pick up laundry from neighbors, wash and fold it at home, and bring it back. You keep 89 percent of every
          order, sent to your bank through Stripe once the order is delivered and paid. Takes about 10 minutes. Have your driver&apos;s license, registration, insurance card and a photo
          of your washer and dryer ready.
        </p>
        <ApplyForm areas={areas} />
      </div>
    </BrandShell>
  );
}

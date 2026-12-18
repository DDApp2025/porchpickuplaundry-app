import { BrandShell } from "@/components/brand-shell";
import { getT } from "@/i18n/server";
import { env } from "@/lib/env";
import { normalizeZip } from "@/lib/service-areas";

export async function generateMetadata() {
  const t = await getT("booking");
  return { title: t("outOfArea") };
}
export const dynamic = "force-dynamic";

/**
 * Where a plain (no script) booking form post lands when the ZIP is outside the service area: nothing was
 * booked or charged, and a small form adds the visitor to the waitlist (POST /api/waitlist).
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
        {q.joined ? (
          <p className="rounded-lg border border-green-300 bg-green-50 px-4 py-3 text-sm text-green-900" role="status" data-testid="waitlist-joined">
            {t("waitlistJoined")}
          </p>
        ) : (
          <form method="post" action="/api/waitlist" className="space-y-3" data-testid="waitlist-form">
            {q.error ? (
              <p className="text-sm text-red-800" role="alert">
                {t("waitlistError")}
              </p>
            ) : null}
            <input type="hidden" name="language" value={lang} />
            <input type="text" name="_gotcha" className="hidden" tabIndex={-1} autoComplete="off" aria-hidden="true" />
            <label className="block">
              <span className="field-label">{t("waitlistEmail")}</span>
              <input className="field" type="email" name="email" required autoComplete="email" />
            </label>
            <label className="block">
              <span className="field-label">{t("waitlistZip")}</span>
              <input className="field" name="zip" required inputMode="numeric" defaultValue={zip ?? ""} />
            </label>
            <button type="submit" className="btn btn-gold">
              {t("waitlistButton")}
            </button>
          </form>
        )}
        <a className="btn btn-outline" href={env.marketingUrl}>
          {t("backToSite")}
        </a>
      </div>
    </BrandShell>
  );
}

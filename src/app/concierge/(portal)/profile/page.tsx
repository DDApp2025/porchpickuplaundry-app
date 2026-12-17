import { StripeStatus } from "@/components/stripe-status";
import { SubmitButton } from "@/components/submit-button";
import { getLocale } from "@/i18n/server";
import { translator } from "@/i18n/translate";
import { requireRunner } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { AREA_NAMES, areaForZip, groupZipsByArea } from "@/lib/service-areas";
import { getSettings } from "@/lib/settings";
import { requirementsDue, stripeBadge } from "@/lib/stripe-logic";
import { updateDetailsAction, updateInsuranceAction } from "./actions";

export async function generateMetadata() {
  const t = translator(await getLocale(), "runner");
  return { title: t("metaProfile") };
}

const fileClass = "field file:mr-3 file:rounded-full file:border-0 file:bg-cream-2 file:px-3 file:py-1 file:text-navy";

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ notice?: string; error?: string }> }) {
  const { runner } = await requireRunner();
  const { notice, error } = await searchParams;
  const locale = await getLocale();
  const t = translator(locale, "runner");
  const settings = await getSettings();
  const groups = groupZipsByArea(settings.service_area_zips);
  const areas = AREA_NAMES.filter((a) => groups[a].length > 0);
  const myAreas = new Set(runner.service_zips.map(areaForZip));

  const badge = stripeBadge(runner);
  const due = requirementsDue(runner.stripe_requirements);
  const ins = (runner.insurance ?? {}) as { carrier?: string; policy_number?: string; expires_on?: string };
  const insExpired = ins.expires_on ? new Date(`${ins.expires_on}T23:59:59`) < new Date() : false;

  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <h1 className="text-3xl text-navy mb-1">{t("profileTitle")}</h1>
        <p className="text-muted">
          {runner.name} · {runner.email}
        </p>
      </div>
      {notice ? (
        <div className="rounded-lg border border-green-300 bg-green-50 px-4 py-3 text-sm text-green-900" role="status">
          {notice}
        </div>
      ) : null}
      {error ? (
        <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900" role="alert">
          {error}
        </div>
      ) : null}

      <div className="card space-y-3" data-testid="stripe-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl text-navy">{t("payoutsTitle")}</h2>
          <StripeStatus runner={runner} forRunner />
        </div>
        {badge === "ready" ? (
          <p className="text-sm text-muted">{t("payoutsReady")}</p>
        ) : (
          <p className="text-sm text-muted">
            {t("payoutsIntro")}
            {due.length ? ` ${t(due.length === 1 ? "stripeNeedsOne" : "stripeNeedsOther", { n: due.length })}` : ""}
          </p>
        )}
        {badge !== "ready" ? <p className="text-sm">{t("bankHaveReady")}</p> : null}
        <p className="text-xs text-muted" data-testid="stripe-language-note">
          {t("stripeLanguage")}
        </p>
        {runner.status === "approved" || runner.status === "suspended" ? (
          <div className="flex flex-wrap gap-2">
            {/* Plain links to routes that redirect to Stripe (not server actions). */}
            {badge !== "ready" ? (
              <a className="btn btn-gold" href="/concierge/profile/stripe/start">
                {badge === "not_started" ? t("setUpStripe") : t("continueStripeSetup")}
              </a>
            ) : null}
            {runner.stripe_account_id && runner.stripe_details_submitted ? (
              <a className="btn btn-outline" href="/concierge/profile/stripe/dashboard">
                {t("openDashboard")}
              </a>
            ) : null}
          </div>
        ) : null}
      </div>

      <form action={updateDetailsAction} className="card space-y-4">
        <h2 className="text-xl text-navy">{t("contactTitle")}</h2>
        <label className="block">
          <span className="field-label">{t("mobilePhone")}</span>
          <input className="field" name="phone" type="tel" inputMode="tel" defaultValue={runner.phone} required />
        </label>
        <fieldset>
          <legend className="field-label">{t("areasYouServe")}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {areas.map((a) => (
              <label key={a} className="flex items-center gap-3 rounded-lg border border-stone bg-cream px-3 py-2">
                <input type="checkbox" name="areas" value={a} defaultChecked={myAreas.has(a)} className="h-4 w-4 accent-[var(--gold)]" />
                <span>{a}</span>
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-muted">{t("zipCount", { n: runner.service_zips.length })}</p>
        </fieldset>
        <SubmitButton className="btn btn-primary" pendingLabel={t("saving")}>
          {t("saveChanges")}
        </SubmitButton>
      </form>

      <form action={updateInsuranceAction} className="card space-y-4">
        <div>
          <h2 className="text-xl text-navy">{t("insuranceTitle")}</h2>
          <p className={`text-sm ${insExpired ? "text-red-800 font-medium" : "text-muted"}`}>
            {ins.carrier ? t("insCarrierPolicy", { carrier: ins.carrier, policy: ins.policy_number ?? "" }) : ""}
            {ins.expires_on ? t(insExpired ? "insExpired" : "insExpires", { date: formatDate(ins.expires_on, locale) }) : t("insNoExpiration")}
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="block">
            <span className="field-label">{t("insCompany")}</span>
            <input className="field" name="insurance_carrier" defaultValue={ins.carrier ?? ""} />
          </label>
          <label className="block">
            <span className="field-label">{t("policyNumber")}</span>
            <input className="field" name="insurance_policy" defaultValue={ins.policy_number ?? ""} />
          </label>
          <label className="block">
            <span className="field-label">{t("expires")}</span>
            <input className="field" name="insurance_expires" type="date" />
          </label>
        </div>
        <label className="block">
          <span className="field-label">{t("newInsuranceCard")}</span>
          <input className={fileClass} name="insurance_card" type="file" accept="image/jpeg,image/png,application/pdf" />
          <span className="mt-1 block text-xs text-muted">{t("fileHint")}</span>
        </label>
        <SubmitButton className="btn btn-primary" pendingLabel={t("uploading")}>
          {t("updateInsurance")}
        </SubmitButton>
      </form>
    </div>
  );
}

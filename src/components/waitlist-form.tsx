import { getT } from "@/i18n/server";

/**
 * The waitlist sign-up (name, email, ZIP), posted to /api/waitlist without JavaScript. Used when booking is not
 * open yet (/launching-soon, source not_open) and outside the service area (/out-of-area, source out_of_area).
 * No payment is taken.
 */
export async function WaitlistForm({ source, zip, lang, joined, error }: { source: "not_open" | "out_of_area"; zip: string | null; lang: "en" | "es"; joined: boolean; error: boolean }) {
  const t = await getT("booking");
  if (joined) {
    return (
      <p className="rounded-lg border border-green-300 bg-green-50 px-4 py-3 text-sm text-green-900" role="status" data-testid="waitlist-joined">
        {t("waitlistThanks")}
      </p>
    );
  }
  return (
    <form method="post" action="/api/waitlist" className="space-y-3" data-testid="waitlist-form">
      {error ? (
        <p className="text-sm text-red-800" role="alert">
          {t("waitlistError")}
        </p>
      ) : null}
      <input type="hidden" name="language" value={lang} />
      <input type="hidden" name="source" value={source} />
      <input type="text" name="_gotcha" className="hidden" tabIndex={-1} autoComplete="off" aria-hidden="true" />
      <label className="block">
        <span className="field-label">{t("waitlistName")}</span>
        <input className="field" name="name" autoComplete="name" maxLength={120} />
      </label>
      <label className="block">
        <span className="field-label">{t("waitlistEmail")}</span>
        <input className="field" type="email" name="email" required autoComplete="email" />
      </label>
      <label className="block">
        <span className="field-label">{t("waitlistZip")}</span>
        <input className="field" name="zip" required inputMode="numeric" defaultValue={zip ?? ""} />
      </label>
      <button type="submit" className="btn btn-gold">
        {t("waitlistJoin")}
      </button>
    </form>
  );
}

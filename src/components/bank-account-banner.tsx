import { getT } from "@/i18n/server";
import { needsBankAccount } from "@/lib/bank-step";
import type { Database } from "@/lib/supabase/database.types";

type RunnerRow = Database["public"]["Tables"]["runners"]["Row"];

/**
 * Item 17: shown at the top of every Linen Concierge page until the bank account is added. A Linen Concierge who started the
 * secure form and stopped sees "Finish adding your bank account"; the button resumes where they left off
 * (the start route makes a fresh Stripe link for the same account).
 */
export async function BankAccountBanner({ runner }: { runner: RunnerRow }) {
  if (!needsBankAccount(runner)) return null;
  const t = await getT("runner");
  const started = Boolean(runner.stripe_account_id);
  return (
    <div className="card mb-5 border-2 border-gold bg-gold-light space-y-3" data-testid="stripe-setup-needed" role="region" aria-label={t("checkBank")}>
      <p className="text-lg font-medium text-navy">{started ? t("bankBannerResume") : t("bankBannerNew")}</p>
      {/* Plain link to a route that redirects to Stripe's secure form (not a server action). */}
      <a className="btn btn-gold text-base" href="/concierge/profile/stripe/start" data-testid="bank-banner-button">
        {started ? t("continueStripeSetup") : t("setUpStripe")}
      </a>
      <p className="text-sm text-navy/80">{t("bankHaveReady")}</p>
    </div>
  );
}

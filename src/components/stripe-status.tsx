import { getT } from "@/i18n/server";
import { requirementsDue, stripeBadge, type RunnerStripeFields } from "@/lib/stripe-logic";

const TONE = {
  not_started: "bg-red-50 text-red-900 border-red-300",
  in_progress: "bg-gold-light text-navy border-gold",
  ready: "bg-green-50 text-green-900 border-green-300",
} as const;

/** Translation keys (namespace runner) for each badge; the English text matches STRIPE_BADGE_LABEL. */
const LABEL = { not_started: "badgeNotStarted", in_progress: "badgeInProgress", ready: "badgeReady" } as const;

/**
 * Payout setup badge. Admin pages (the default) show "Stripe: Not started / In progress / Ready" plus how
 * many details Stripe still needs. Linen Concierges never see the word Stripe here (LAUNCH_PLAN item 16): they see
 * "Bank account added" or "Bank account needed".
 */
export async function StripeStatus({
  runner,
  showDue = true,
  forRunner = false,
}: {
  runner: RunnerStripeFields;
  showDue?: boolean;
  forRunner?: boolean;
}) {
  const t = await getT("runner");
  const badge = stripeBadge(runner);
  const due = requirementsDue(runner.stripe_requirements).length;
  if (forRunner) {
    return (
      <span className="inline-flex flex-wrap items-center gap-2" data-testid="stripe-status">
        <span className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${TONE[badge === "ready" ? "ready" : "not_started"]}`}>
          {t(badge === "ready" ? "bankAdded" : "bankNeeded")}
        </span>
      </span>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2" data-testid="stripe-status">
      <span className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${TONE[badge]}`}>
        {t("stripeBadge", { label: t(LABEL[badge]) })}
      </span>
      {showDue && badge !== "ready" && due > 0 ? (
        <span className="text-xs text-muted">
          {t(due === 1 ? "dueOne" : "dueOther", { n: due })}
        </span>
      ) : null}
    </span>
  );
}

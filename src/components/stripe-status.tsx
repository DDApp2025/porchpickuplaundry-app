import { getT } from "@/i18n/server";
import { requirementsDue, stripeBadge, type RunnerStripeFields } from "@/lib/stripe-logic";

const TONE = {
  not_started: "bg-red-50 text-red-900 border-red-300",
  in_progress: "bg-gold-light text-navy border-gold",
  ready: "bg-green-50 text-green-900 border-green-300",
} as const;

/** Translation keys (namespace runner) for each badge; the English text matches STRIPE_BADGE_LABEL. */
const LABEL = { not_started: "badgeNotStarted", in_progress: "badgeInProgress", ready: "badgeReady" } as const;

/** Stripe payout setup badge: Not started / In progress / Ready, plus how many details Stripe still needs. */
export async function StripeStatus({ runner, showDue = true }: { runner: RunnerStripeFields; showDue?: boolean }) {
  const t = await getT("runner");
  const badge = stripeBadge(runner);
  const due = requirementsDue(runner.stripe_requirements).length;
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

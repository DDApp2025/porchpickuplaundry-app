import { requirementsDue, STRIPE_BADGE_LABEL, stripeBadge, type RunnerStripeFields } from "@/lib/stripe-logic";

const TONE = {
  not_started: "bg-red-50 text-red-900 border-red-300",
  in_progress: "bg-gold-light text-navy border-gold",
  ready: "bg-green-50 text-green-900 border-green-300",
} as const;

/** Stripe payout setup badge: Not started / In progress / Ready, plus how many details Stripe still needs. */
export function StripeStatus({ runner, showDue = true }: { runner: RunnerStripeFields; showDue?: boolean }) {
  const badge = stripeBadge(runner);
  const due = requirementsDue(runner.stripe_requirements).length;
  return (
    <span className="inline-flex flex-wrap items-center gap-2" data-testid="stripe-status">
      <span className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${TONE[badge]}`}>
        Stripe: {STRIPE_BADGE_LABEL[badge]}
      </span>
      {showDue && badge !== "ready" && due > 0 ? (
        <span className="text-xs text-muted">
          {due} item{due === 1 ? "" : "s"} due
        </span>
      ) : null}
    </span>
  );
}

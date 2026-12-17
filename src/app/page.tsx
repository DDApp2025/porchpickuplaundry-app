import Link from "next/link";
import { BrandShell } from "@/components/brand-shell";
import { BenefitCards, NeedsList, RunnerHero, RunnerSignInLink, StepsList } from "@/components/runner-pitch";
import { env } from "@/lib/env";
import { runnerPitchNumbers } from "@/lib/runner-pitch";
import { getSettings } from "@/lib/settings";

// Home page: an advertisement for prospective Runners (copy from LAUNCH_PLAN.md Part A item 1).
// Customers book on the marketing site; admins sign in at /admin/login (not linked here).
// Numbers come from settings, so they follow any price or fee change.

export const dynamic = "force-dynamic";

export default async function Home() {
  const settings = await getSettings();
  const n = runnerPitchNumbers(settings);
  const marketingHost = env.marketingUrl.replace(/^https?:\/\//, "");

  return (
    <BrandShell hero={<RunnerHero n={n} applyHref="/apply" />}>
      <div className="mx-auto max-w-5xl space-y-10 py-4">
        <p className="text-center text-sm">
          Already a Runner? <RunnerSignInLink />
        </p>

        <section aria-labelledby="why">
          <h2 id="why" className="text-3xl text-navy mb-5 text-center">
            Why Runners like it
          </h2>
          <BenefitCards n={n} />
        </section>

        <div className="grid gap-5 md:grid-cols-3">
          <section className="card" aria-labelledby="how-it-works">
            <h2 id="how-it-works" className="text-2xl text-navy mb-4">
              How it works
            </h2>
            <StepsList />
            <p className="mt-4 text-sm text-muted">
              Then for each order: accept it, pick up the bags from the customer&apos;s porch, wash and fold them at home, bring them back, and get paid.
            </p>
          </section>

          <section className="card" aria-labelledby="what-you-need">
            <h2 id="what-you-need" className="text-2xl text-navy mb-4">
              What you need
            </h2>
            <NeedsList />
          </section>

          <section className="card" aria-labelledby="how-pay-works">
            <h2 id="how-pay-works" className="text-2xl text-navy mb-4">
              How pay works
            </h2>
            <p className="text-sm mb-2">
              You keep <strong>{n.runnerPct}% of each order</strong>, including rush fees and specialty items like comforters and dog beds.
            </p>
            <p className="text-sm text-muted">
              You are paid through Stripe. When an order is delivered and the customer has paid, your share is sent to your Stripe account, and Stripe
              pays it out to your bank.
            </p>
          </section>
        </div>

        <div className="text-center">
          <Link href="/apply" className="btn btn-gold btn-lg">
            Apply now
          </Link>
          <p className="mt-3 text-sm text-muted">Takes about 10 minutes. No cost to join.</p>
        </div>

        <p className="text-center text-sm text-muted">
          Looking to book a pickup? Go to{" "}
          <a href={env.marketingUrl} className="text-navy underline">
            {marketingHost}
          </a>
        </p>
      </div>
    </BrandShell>
  );
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { getT } from "@/i18n/server";
import { requireRunner } from "@/lib/auth/session";
import { createServiceClient } from "@/lib/supabase/service";
import { RunnerShell } from "../runner-shell";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const t = await getT("runner");
  return { title: t("metaGetReady") };
}

function Step({ n, done, title, doneLabel, toDoLabel, children }: { n: number; done: boolean; title: string; doneLabel: string; toDoLabel: string; children?: React.ReactNode }) {
  return (
    <li className={`card flex gap-4 ${done ? "" : "border-2 border-gold"}`} data-testid={`get-ready-step-${n}`} data-done={done ? "true" : "false"}>
      <span
        aria-hidden
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-lg font-semibold ${done ? "bg-green-700 text-white" : "bg-gold text-navy"}`}
      >
        {done ? "\u2713" : n}
      </span>
      <div className="space-y-3 min-w-0 flex-1">
        <p className="text-lg font-medium text-navy">
          {n}. {title} <span className="sr-only">({done ? doneLabel : toDoLabel})</span>
        </p>
        {children}
      </div>
    </li>
  );
}

/**
 * Item 17: "Get ready to earn". The first sign-in after approval lands here (the approval email's link, or the
 * portal home on a first visit). A two step checklist: 1. Application approved (checked), 2. Add your bank
 * account, with one large button and nothing competing with it.
 */
export default async function GetReadyPage() {
  const { runner } = await requireRunner();
  if (runner.status !== "approved") redirect("/concierge");
  const t = await getT("runner");

  if (!runner.get_ready_seen_at) {
    // Best effort: the portal home stops sending the Linen Concierge here once they have seen it.
    const { error } = await createServiceClient().from("runners").update({ get_ready_seen_at: new Date().toISOString() }).eq("id", runner.id);
    if (error) console.error("[get-ready] could not record the visit", error.message);
  }

  const ready = Boolean(runner.stripe_ready);
  const started = Boolean(runner.stripe_account_id);
  const labels = { doneLabel: t("stepDone"), toDoLabel: t("stepToDo") };

  return (
    <RunnerShell>
      <div className="max-w-xl" data-testid="get-ready">
        <h1 className="text-3xl text-navy mb-1">{t("getReadyTitle")}</h1>
        <p className="text-muted mb-5">{ready ? t("getReadyDone") : t("getReadyIntro")}</p>
        <ol className="space-y-4">
          <Step n={1} done title={t("checkApproved")} {...labels} />
          <Step n={2} done={ready} title={t("checkBank")} {...labels}>
            {ready ? (
              <p className="text-sm text-green-900">{t("getReadyDone")}</p>
            ) : (
              <>
                <p>{t("checkBankBody")}</p>
                {/* Plain link to a route that redirects to Stripe's secure form (not a server action). */}
                <a className="btn btn-gold w-full py-4 text-lg" href="/concierge/profile/stripe/start" data-testid="get-ready-bank-button">
                  {started ? t("continueStripeSetup") : t("setUpStripe")}
                </a>
                <p className="text-sm text-muted">{t("bankHaveReady")}</p>
                <p className="text-xs text-muted">{t("stripeLanguage")}</p>
              </>
            )}
          </Step>
        </ol>
        {ready ? (
          <Link className="btn btn-gold mt-6" href="/concierge">
            {t("seeOpenPickups")}
          </Link>
        ) : null}
      </div>
    </RunnerShell>
  );
}

import "server-only";
import { env } from "@/lib/env";
import { logRunnerEvent, refreshLaunchReady } from "@/lib/runners";
import { getStripe } from "@/lib/stripe";
import { accountStatusFromStripe, isStripeReady, type StripeAccountLike } from "@/lib/stripe-logic";
import { createServiceClient } from "@/lib/supabase/service";
import type { Database } from "@/lib/supabase/database.types";
import { retryTransfersForRunner } from "@/lib/transfers";

type RunnerRow = Database["public"]["Tables"]["runners"]["Row"];

export const STRIPE_RETURN_PATH = "/concierge/profile/stripe/return";
export const STRIPE_START_PATH = "/concierge/profile/stripe/start";

/**
 * Creates the Linen Concierge's Stripe Connect Express account the first time they ask to set up payouts, and returns
 * a Stripe onboarding link (bank and tax details are collected by Stripe, not by this app).
 * The account is created with an idempotency key per Linen Concierge, so two quick clicks still make one account.
 */
export async function onboardingLink(runner: Pick<RunnerRow, "id" | "email" | "stripe_account_id">): Promise<string> {
  const stripe = getStripe();
  let accountId = runner.stripe_account_id;
  if (!accountId) {
    const account = await stripe.accounts.create(
      {
        type: "express",
        country: "US",
        email: runner.email,
        business_type: "individual",
        capabilities: { transfers: { requested: true } },
        business_profile: {
          product_description: "Independent Linen Concierge for Porch Pickup Laundry: laundry pickup, wash and fold, and delivery",
          url: env.marketingUrl,
        },
        metadata: { runner_id: runner.id },
      },
      { idempotencyKey: `account-${runner.id}` },
    );
    accountId = account.id;
    const supabase = createServiceClient();
    const { data: saved } = await supabase
      .from("runners")
      .update({ stripe_account_id: accountId, stripe_updated_at: new Date().toISOString(), ...accountStatusFromStripe(account) })
      .eq("id", runner.id)
      .is("stripe_account_id", null)
      .select("stripe_account_id")
      .maybeSingle();
    if (!saved) {
      // Someone (another tab) saved an account first: use theirs.
      const { data: current } = await supabase.from("runners").select("stripe_account_id").eq("id", runner.id).single();
      accountId = current?.stripe_account_id ?? accountId;
    } else {
      await logRunnerEvent({ runnerId: runner.id, eventType: "stripe_account_created", note: `Stripe Express account ${accountId}` });
    }
  }

  const link = await stripe.accountLinks.create({
    account: accountId,
    type: "account_onboarding",
    refresh_url: `${env.appUrl}${STRIPE_START_PATH}`,
    return_url: `${env.appUrl}${STRIPE_RETURN_PATH}`,
  });
  return link.url;
}

/** One-time link into the Linen Concierge's Stripe Express dashboard (payouts, bank account, tax forms). */
export async function expressDashboardLink(accountId: string): Promise<string> {
  const link = await getStripe().accounts.createLoginLink(accountId);
  return link.url;
}

/**
 * Stores a Stripe Account's status on its Linen Concierge. When the Linen Concierge becomes ready, launch readiness is checked
 * again (it counts Stripe-ready Linen Concierges) and any transfers that were waiting for this Linen Concierge are sent.
 * Returns the Linen Concierge id, or null if no Linen Concierge has this account.
 */
export async function applyAccountStatus(account: StripeAccountLike): Promise<{ runnerId: string; ready: boolean; becameReady: boolean } | null> {
  const supabase = createServiceClient();
  const { data: before } = await supabase
    .from("runners")
    .select("id, stripe_payouts_enabled, stripe_transfers_active")
    .eq("stripe_account_id", account.id)
    .maybeSingle();
  if (!before) return null;

  const status = accountStatusFromStripe(account);
  const { error } = await supabase
    .from("runners")
    .update({ ...status, stripe_updated_at: new Date().toISOString() })
    .eq("id", before.id);
  if (error) throw new Error(`Could not save the Stripe status: ${error.message}`);

  const wasReady = isStripeReady(before);
  const ready = isStripeReady(status);
  if (ready !== wasReady) {
    await logRunnerEvent({
      runnerId: before.id,
      eventType: ready ? "stripe_ready" : "stripe_not_ready",
      note: ready ? "Stripe payouts are set up" : `Stripe needs more information: ${status.stripe_requirements.join(", ") || "see Stripe"}`,
    });
    await refreshLaunchReady();
  }
  if (ready) await retryTransfersForRunner(before.id);
  return { runnerId: before.id, ready, becameReady: ready && !wasReady };
}

/** Reads the Linen Concierge's account from Stripe and stores its status. */
export async function refreshRunnerStripe(runnerId: string) {
  const supabase = createServiceClient();
  const { data: runner } = await supabase.from("runners").select("id, stripe_account_id").eq("id", runnerId).maybeSingle();
  if (!runner) return { ok: false as const, message: "Linen Concierge not found." };
  if (!runner.stripe_account_id) return { ok: false as const, message: "This Linen Concierge has not started Stripe setup yet." };
  const account = await getStripe().accounts.retrieve(runner.stripe_account_id);
  const result = await applyAccountStatus(account);
  return { ok: true as const, ready: Boolean(result?.ready), requirements: accountStatusFromStripe(account).stripe_requirements };
}

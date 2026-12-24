import { NextResponse, type NextRequest } from "next/server";
import { alertAdminsLateRushOrders, alertAdminsUnacceptedOrders } from "@/lib/admin-alerts";
import { isCronAuthorized } from "@/lib/cron";
import { refreshLaunchStateFromCron } from "@/lib/launch";
import { cancelUnacceptedOrders } from "@/lib/orders";
import { cancelUnpaidBookings, remindUnpaidBookings, retryDeclinedExtraCharges } from "@/lib/payments";
import { remindRunnersBankAccount } from "@/lib/runners";
import { remindUnfinishedApplications } from "@/lib/application-reminders";
import { sweepUnfinishedTransfers } from "@/lib/transfers";
import { reconcilePendingTips, sweepTipTransfers } from "@/lib/tips";
import { retryTipEmails } from "@/lib/tip-notifications";

export const dynamic = "force-dynamic";

/**
 * Emails all admins about paid orders that no Linen Concierge has accepted (12 hours after they opened, or 6 PM the
 * evening before pickup, whichever comes first), and cancels with a full refund those still unaccepted 2 hours before
 * their pickup window (src/lib/unaccepted.ts). Also notices booking opening or closing (enough Linen Concierges
 * ready) and sends the waitlist emails still owed (src/lib/launch.ts). Called every 15 minutes by the
 * GitHub Actions workflow .github/workflows/scheduled-alerts.yml (Vercel's free plan runs cron only once a
 * day, which is too slow for a 2 hour alert). Each order is alerted once per time it is open to Linen Concierges.
 * The same run emails admins once about each Rush order not delivered by 8 PM on its pickup day, and emails
 * approved Linen Concierges whose bank account is still missing (24 and 72 hours after approval, item 17),
 * reminds once (after 1 hour) and then cancels (after 24 hours) bookings whose card payment never went through,
 * and retries the saved card once a day, up to 3 times, after it was declined for the extra at pickup.
 */
async function run(request: NextRequest) {
  if (!isCronAuthorized(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const now = new Date();
    const result = await alertAdminsUnacceptedOrders(now);
    const late = await alertAdminsLateRushOrders(now);
    // Separate, so a reminder problem never stops the admin alerts above from being reported.
    let bankReminders: number | string = 0;
    try {
      bankReminders = (await remindRunnersBankAccount(now)).reminded.length;
    } catch (e) {
      console.error("[cron:bank-reminders]", e);
      bankReminders = "failed";
    }
    // Each step separate, so one problem never stops the others.
    const step = async <T,>(name: string, fn: () => Promise<T[]>): Promise<number | string> => {
      try {
        return (await fn()).length;
      } catch (e) {
        console.error(`[cron:${name}]`, e);
        return "failed";
      }
    };
    const unacceptedCanceled = await step("unaccepted-cancel", () => cancelUnacceptedOrders(now));
    let launch: { ready: boolean; waitlistEmailed: number } | string = "failed";
    try {
      const r = await refreshLaunchStateFromCron();
      launch = { ready: r.ready, waitlistEmailed: r.waitlistEmailed };
    } catch (e) {
      console.error("[cron:launch]", e);
    }
    const unpaidReminded = await step("unpaid-reminders", () => remindUnpaidBookings(now));
    const unpaidCanceled = await step("unpaid-bookings", () => cancelUnpaidBookings(now));
    const cardRetries = await step("card-retries", () => retryDeclinedExtraCharges(now));
    // Last: a share left unsent (or partly sent) by an earlier call is sent now.
    const transfersSwept = await step("transfers", () => sweepUnfinishedTransfers(now));
    // Tips: charges whose answer was lost and payment pages left open, then tips paid but not yet sent.
    const tipsChecked = await step("tips", () => reconcilePendingTips(now));
    const tipTransfersSwept = await step("tip-transfers", () => sweepTipTransfers(now));
    const tipEmailsRetried = await step("tip-emails", () => retryTipEmails(now));
    // Two-step application (LAUNCH_PLAN.md section 18): people who saved step 1 and have not finished step 2.
    const applicationReminders = await step("application-reminders", async () => (await remindUnfinishedApplications(now)).reminded);
    return NextResponse.json(
      { ok: true, checked: result.checked, alerted: result.alerted.length, unacceptedCanceled, launch, rushLate: late.alerted.length, bankReminders, unpaidReminded, unpaidCanceled, cardRetries, transfersSwept, tipsChecked, tipTransfersSwept, tipEmailsRetried, applicationReminders },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    console.error("[cron:unaccepted-orders]", e);
    return NextResponse.json({ ok: false, error: "Check failed" }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;

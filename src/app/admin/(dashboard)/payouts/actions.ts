import "server-only";

import { fail, runAction, succeed, type ActionResult } from "@/lib/action-result";
import { requireAdmin } from "@/lib/auth/session";
import { normalizePeriodStart } from "@/lib/payouts";
import { transferForOrder } from "@/lib/transfers";
import { transferTip } from "@/lib/tips";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The payouts view for a week, so the page shows the week the action worked on. */
function viewFor(period: string | null) {
  return period ? `/admin/payouts?period=${period}` : "/admin/payouts";
}

/**
 * "Retry transfer" on /admin/payouts: tries the Stripe transfer of an order's Linen Concierge share again (after a
 * failure, or once the Linen Concierge finished Stripe setup). For an order whose invoice was waived, the admin's press
 * is the decision to pay the Linen Concierge anyway, from the platform's Stripe balance.
 */
export async function retryTransferAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const { profileId } = await requireAdmin();
    const orderId = String(formData.get("order_id") ?? "");
    const period = normalizePeriodStart(String(formData.get("period") ?? ""));
    if (!UUID.test(orderId)) fail("That order is not valid.", viewFor(period));
    const result = await transferForOrder(orderId, { adminOverride: true, actorId: profileId });
    if (result.status === "transferred") succeed(`${result.message} Stripe transfer ${result.transferId}.`, viewFor(period));
    if (result.status === "skipped" && result.message === "Already transferred.") succeed("This transfer was already sent.", viewFor(period));
    if (result.status === "pending") fail(`Not sent yet: ${result.message}`, viewFor(period));
    fail(result.status === "failed" ? `Stripe refused the transfer: ${result.message}` : result.message, viewFor(period));
  });
}

/** "Retry tip transfer" on /admin/payouts: sends a paid tip to the Linen Concierge again (it is sent once, in full). */
export async function retryTipTransferAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const { profileId } = await requireAdmin();
    const tipId = String(formData.get("tip_id") ?? "");
    const period = normalizePeriodStart(String(formData.get("period") ?? ""));
    if (!UUID.test(tipId)) fail("That tip is not valid.", viewFor(period));
    const result = await transferTip(tipId, profileId);
    if (result.status === "transferred") succeed(result.message, viewFor(period));
    if (result.status === "skipped" && result.message === "Already sent.") succeed("This tip was already sent.", viewFor(period));
    if (result.status === "pending") fail(`Not sent yet: ${result.message}`, viewFor(period));
    fail(result.status === "failed" ? `Stripe refused the transfer: ${result.message}` : result.message, viewFor(period));
  });
}

// When an order that no Runner has accepted is due an admin alert. Pure, covered by unaccepted.test.ts.

/** Hours an order may stay open to Runners before admins are emailed. */
export const UNACCEPTED_ALERT_HOURS = 2;

export type UnacceptedCheck = {
  status: string;
  runner_id: string | null;
  /** When the order last became open to Runners (status pending). */
  pending_since: string | null;
  /** When admins were last alerted about it. */
  unaccepted_alert_at: string | null;
};

/**
 * True when the order is open to Runners (pending, no Runner), has been for at least `hours`, and admins have
 * not been alerted since it last opened (an order released by a Runner and reopened gets a fresh alert).
 */
export function isUnacceptedAlertDue(order: UnacceptedCheck, now: Date, hours = UNACCEPTED_ALERT_HOURS): boolean {
  if (order.status !== "pending" || order.runner_id || !order.pending_since) return false;
  const since = new Date(order.pending_since).getTime();
  if (Number.isNaN(since) || now.getTime() - since < hours * 3_600_000) return false;
  if (order.unaccepted_alert_at && new Date(order.unaccepted_alert_at).getTime() >= since) return false;
  return true;
}

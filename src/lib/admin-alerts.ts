import "server-only";
import { createElement, type ReactElement } from "react";
import { sendEmail } from "@/lib/email/send";
import { env } from "@/lib/env";
import { formatDate, formatDateTime, formatPhone, statusLabel, windowLabel } from "@/lib/format";
import { formatCents, orderRushPct } from "@/lib/pricing";
import { areaForZip } from "@/lib/service-areas";
import { getSettings } from "@/lib/settings";
import { createServiceClient } from "@/lib/supabase/service";
import type { Database } from "@/lib/supabase/database.types";
import AdminNewApplication from "@/emails/admin-new-application";
import AdminNewBooking from "@/emails/admin-new-booking";
import AdminOrderUnaccepted from "@/emails/admin-order-unaccepted";
import AdminRushLate from "@/emails/admin-rush-late";
import AdminTipAfterRefund from "@/emails/admin-tip-after-refund";
import { isRushLate, vegasDate } from "@/lib/rush";
import { isUnacceptedAlertDue, UNACCEPTED_ALERT_HOURS } from "@/lib/unaccepted";

type OrderRow = Database["public"]["Tables"]["orders"]["Row"];

function shortOrderNumber(orderId: string) {
  return orderId.replace(/-/g, "").slice(0, 8).toUpperCase();
}

/** Emails every admin address on the Settings page. Never throws (sendEmail logs failures). */
async function emailAdmins(input: {
  subject: string;
  template: string;
  react: ReactElement;
  relatedOrderId?: string | null;
  relatedRunnerId?: string | null;
  adminEmails?: string[];
}) {
  let admins = input.adminEmails;
  if (!admins) {
    try {
      admins = (await getSettings()).admin_emails;
    } catch (e) {
      console.error("[admin-alerts] could not load admin emails", e);
      return;
    }
  }
  for (const to of admins) {
    await sendEmail({
      to,
      subject: input.subject,
      template: input.template,
      react: input.react,
      relatedOrderId: input.relatedOrderId ?? null,
      relatedRunnerId: input.relatedRunnerId ?? null,
    });
  }
}

/** A Linen Concierge application came in. */
export async function alertAdminsNewApplication(a: { runnerId: string; name: string; email: string; phone: string; travelMiles: number; homeZip: string | null; documents: number }) {
  await emailAdmins({
    subject: `New Linen Concierge application: ${a.name}`,
    template: "admin-new-application",
    relatedRunnerId: a.runnerId,
    react: createElement(AdminNewApplication, {
      applicantName: a.name,
      email: a.email,
      phone: formatPhone(a.phone),
      travel: `Up to ${a.travelMiles} miles from home ZIP ${a.homeZip ?? "(unknown)"}${a.homeZip ? ` (${areaForZip(a.homeZip)})` : ""}`,
      documents: a.documents,
      adminApplicationUrl: `${env.appUrl}/admin/applications/${a.runnerId}`,
    }),
  });
}

/** A customer booked (bookings outside the service area get their own admin email instead). */
export async function alertAdminsNewBooking(order: OrderRow, adminEmails?: string[]) {
  const bags = order.estimated_bags === 1 ? "1 bag (billed as the 2 bag minimum)" : `${order.estimated_bags} bags`;
  await emailAdmins({
    adminEmails,
    subject: `New booking ${shortOrderNumber(order.id)}: ${order.name}, ${formatDate(order.pickup_date)}${order.rush ? " (Rush)" : ""}`,
    template: "admin-new-booking",
    relatedOrderId: order.id,
    react: createElement(AdminNewBooking, {
      orderNumber: shortOrderNumber(order.id),
      customerName: order.name,
      address: `${order.street}, ${order.city} ${order.state} ${order.zip}`,
      pickupDate: formatDate(order.pickup_date),
      windowLabel: windowLabel(order.window),
      bags,
      rush: order.rush,
      rushPct: orderRushPct(order),
      totalFormatted: formatCents(order.total_cents),
      statusLabel: statusLabel(order.status),
      adminOrderUrl: `${env.appUrl}/admin/orders/${order.id}`,
    }),
  });
}

/**
 * Emails admins about each order that has been open to Linen Concierges (status pending) for UNACCEPTED_ALERT_HOURS
 * without being accepted. Each order is claimed first (unaccepted_alert_at set with a conditional update),
 * so overlapping runs cannot email twice. Called by the scheduled job /api/cron/unaccepted-orders.
 */
export async function alertAdminsUnacceptedOrders(now = new Date()): Promise<{ checked: number; alerted: string[] }> {
  const supabase = createServiceClient();
  const cutoff = new Date(now.getTime() - UNACCEPTED_ALERT_HOURS * 3_600_000).toISOString();
  const { data, error } = await supabase
    .from("orders")
    .select("*")
    .eq("status", "pending")
    .is("runner_id", null)
    .lte("pending_since", cutoff)
    .order("pending_since", { ascending: true })
    .limit(200);
  if (error) throw new Error(`Could not load open orders: ${error.message}`);

  const due = (data ?? []).filter((o) => isUnacceptedAlertDue(o, now));
  if (!due.length) return { checked: data?.length ?? 0, alerted: [] };

  const adminEmails = (await getSettings()).admin_emails;
  const alerted: string[] = [];
  for (const o of due) {
    let claim = supabase.from("orders").update({ unaccepted_alert_at: now.toISOString() }).eq("id", o.id).eq("status", "pending");
    claim = o.unaccepted_alert_at ? claim.eq("unaccepted_alert_at", o.unaccepted_alert_at) : claim.is("unaccepted_alert_at", null);
    const { data: claimed } = await claim.select("id").maybeSingle();
    if (!claimed) continue;
    await emailAdmins({
      adminEmails,
      subject: `No Linen Concierge has accepted order ${shortOrderNumber(o.id)} in ${UNACCEPTED_ALERT_HOURS} hours`,
      template: "admin-order-unaccepted",
      relatedOrderId: o.id,
      react: createElement(AdminOrderUnaccepted, {
        orderNumber: shortOrderNumber(o.id),
        customerName: o.name,
        area: areaForZip(o.zip),
        zip: o.zip,
        pickupDate: formatDate(o.pickup_date),
        windowLabel: windowLabel(o.window),
        rush: o.rush,
        openSince: formatDateTime(o.pending_since),
        hours: UNACCEPTED_ALERT_HOURS,
        adminOrderUrl: `${env.appUrl}/admin/orders/${o.id}`,
      }),
    });
    alerted.push(o.id);
  }
  return { checked: data?.length ?? 0, alerted };
}

/**
 * Emails admins once about each Rush order not marked delivered by 8 PM Las Vegas time on its pickup date
 * (src/lib/rush.ts). Each order is claimed first (rush_late_alert_at set where it is still empty), so overlapping
 * runs cannot email twice. Called by the scheduled job /api/cron/unaccepted-orders.
 */
export async function alertAdminsLateRushOrders(now = new Date()): Promise<{ checked: number; alerted: string[] }> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("orders")
    .select("*")
    .eq("rush", true)
    .is("rush_late_alert_at", null)
    .not("status", "in", "(delivered,completed,canceled,no_show)")
    .lte("pickup_date", vegasDate(now))
    .order("pickup_date", { ascending: true })
    .limit(200);
  if (error) throw new Error(`Could not load Rush orders: ${error.message}`);

  const late = (data ?? []).filter((o) => isRushLate(o, now));
  if (!late.length) return { checked: data?.length ?? 0, alerted: [] };

  const adminEmails = (await getSettings()).admin_emails;
  const runnerIds = [...new Set(late.map((o) => o.runner_id).filter((id): id is string => Boolean(id)))];
  const { data: runners } = runnerIds.length ? await supabase.from("runners").select("id, name").in("id", runnerIds) : { data: [] };
  const runnerName = new Map((runners ?? []).map((r) => [r.id, r.name]));

  const alerted: string[] = [];
  for (const o of late) {
    const { data: claimed } = await supabase
      .from("orders")
      .update({ rush_late_alert_at: now.toISOString() })
      .eq("id", o.id)
      .is("rush_late_alert_at", null)
      .select("id")
      .maybeSingle();
    if (!claimed) continue;
    await emailAdmins({
      adminEmails,
      subject: `Rush order ${shortOrderNumber(o.id)} is late: not delivered by 8 PM`,
      template: "admin-rush-late",
      relatedOrderId: o.id,
      react: createElement(AdminRushLate, {
        orderNumber: shortOrderNumber(o.id),
        customerName: o.name,
        customerContact: o.email || formatPhone(o.phone),
        area: areaForZip(o.zip),
        zip: o.zip,
        pickupDate: formatDate(o.pickup_date),
        statusLabel: statusLabel(o.status),
        runnerName: o.runner_id ? runnerName.get(o.runner_id) ?? "Linen Concierge" : "No Linen Concierge yet",
        adminOrderUrl: `${env.appUrl}/admin/orders/${o.id}`,
      }),
    });
    alerted.push(o.id);
  }
  return { checked: data?.length ?? 0, alerted };
}

/**
 * An order was refunded in full after the customer tipped (tips.refund_flagged_at was claimed first), or the tip's
 * own charge was refunded at Stripe after the tip was sent (the first recorded refund). Each goes out once. The tip
 * stays with the Linen Concierge until an admin decides otherwise.
 */
export async function alertAdminsTipAfterRefund(orderId: string, tipCents: number, tipSent: boolean, reason: "order_refunded" | "tip_refunded" = "order_refunded") {
  const { data: order } = await createServiceClient().from("orders").select("id, name").eq("id", orderId).maybeSingle();
  if (!order) return;
  await emailAdmins({
    subject:
      reason === "tip_refunded"
        ? `Order ${shortOrderNumber(order.id)}: the ${formatCents(tipCents)} tip was refunded after it was sent to the Linen Concierge`
        : `Order ${shortOrderNumber(order.id)} refunded in full after a ${formatCents(tipCents)} tip`,
    template: "admin-tip-after-refund",
    relatedOrderId: order.id,
    react: createElement(AdminTipAfterRefund, {
      orderNumber: shortOrderNumber(order.id),
      customerName: order.name,
      tipFormatted: formatCents(tipCents),
      tipSent,
      reason,
      adminOrderUrl: `${env.appUrl}/admin/orders/${order.id}`,
    }),
  });
}

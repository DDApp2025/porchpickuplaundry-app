import "server-only";
import { createElement } from "react";
import { alertAdminsLaunchStatus } from "@/lib/admin-alerts";
import { sendEmail } from "@/lib/email/send";
import { env } from "@/lib/env";
import { ilikeExact } from "@/lib/ilike";
import { firstNameOf } from "@/lib/order-notifications";
import { formatCents } from "@/lib/pricing";
import { countReadyRunners } from "@/lib/runners";
import { getSettings, setSetting } from "@/lib/settings";
import { createServiceClient } from "@/lib/supabase/service";
import { toLocale, type Locale } from "@/i18n/config";
import { translator } from "@/i18n/translate";
import AdminWaitlistJoin from "@/emails/admin-waitlist-join";
import CustomerWaitlistOpen from "@/emails/customer-waitlist-open";

// Booking opens only when enough Linen Concierges can take orders (Robert, 2026-12-19).
//
// "Open" means at least settings.launch_runner_threshold Linen Concierges are approved and set up with Stripe
// payouts (runners.stripe_ready), counted live on every booking. Until then the booking form takes no payment and
// offers the waitlist. settings.launch_ready records the last known state, so the change is noticed once:
//   opening   everyone on the waitlist whose ZIP is served is emailed once, and the admins are emailed
//   closing   new bookings go back to the waitlist and the admins are emailed; paid orders carry on
// refreshLaunchState runs when a Linen Concierge is approved, rejected, suspended or reinstated, when their Stripe
// account changes (account.updated), when the threshold is changed in Settings, and every 15 minutes (cron).

export type WaitlistSource = "not_open" | "out_of_area";

/** Waitlist emails sent in one call: the rest go out with the next 15 minute run, so no request runs too long. */
const WAITLIST_BATCH_REFRESH = 25;
const WAITLIST_BATCH_CRON = 200;

/** Whether paid booking is open right now (counted live, never from the stored setting). */
export async function bookingOpenNow(): Promise<{ open: boolean; readyCount: number; threshold: number }> {
  const settings = await getSettings();
  const readyCount = await countReadyRunners();
  return { open: readyCount >= settings.launch_runner_threshold, readyCount, threshold: settings.launch_runner_threshold };
}

/**
 * Records whether booking is open and acts once on a change. The change is claimed with a conditional update of
 * settings.launch_ready, so two runs at once never both send the opening or closing emails. While open, orders
 * left in waiting_for_runners (from before this rule) are released to Linen Concierges, and waitlist emails not
 * sent yet go out (`waitlistBatch` at a time).
 */
export async function refreshLaunchState(actorId?: string | null, waitlistBatch = WAITLIST_BATCH_REFRESH) {
  const supabase = createServiceClient();
  const settings = await getSettings();
  const readyCount = await countReadyRunners();
  const ready = readyCount >= settings.launch_runner_threshold;

  let changed = false;
  if (ready !== settings.launch_ready) {
    const { data: claimed } = await supabase
      .from("settings")
      .update({ value: ready })
      .eq("key", "launch_ready")
      .eq("value", !ready)
      .select("key")
      .maybeSingle();
    if (claimed) changed = true;
    else {
      const { data: row } = await supabase.from("settings").select("key").eq("key", "launch_ready").maybeSingle();
      if (!row) {
        await setSetting("launch_ready", ready);
        changed = true;
      }
    }
  }

  let waitlistEmailed = 0;
  if (ready) {
    await releaseWaitingOrders(actorId ?? null);
    waitlistEmailed = await emailWaitlistOpen(waitlistBatch);
  }
  if (changed) {
    await alertAdminsLaunchStatus({ open: ready, readyCount, threshold: settings.launch_runner_threshold, waitlistEmailed: ready ? waitlistEmailed : null });
  }
  return { ready, readyCount, changed, waitlistEmailed };
}

/** The 15 minute run: notices a change nothing else reported, and sends waitlist emails still owed. */
export async function refreshLaunchStateFromCron() {
  return refreshLaunchState(null, WAITLIST_BATCH_CRON);
}

/** Orders queued as waiting_for_runners before this rule (paid orders now go straight to pending) are released. */
async function releaseWaitingOrders(actorId: string | null) {
  const supabase = createServiceClient();
  const { data: released } = await supabase.from("orders").update({ status: "pending" }).eq("status", "waiting_for_runners").select("*");
  if (!released?.length) return;
  await supabase.from("order_events").insert(
    released.map((o) => ({
      order_id: o.id,
      event_type: "status_change" as const,
      from_status: "waiting_for_runners" as const,
      to_status: "pending" as const,
      note: "Released to Linen Concierges: launch threshold reached",
      actor_id: actorId,
    })),
  );
  const { notifyRunnersOfNewOrder } = await import("@/lib/bookings");
  for (const order of released) await notifyRunnersOfNewOrder(order);
}

/**
 * Emails "Porch Pickup Laundry is now open in your area" once to each person on the waitlist whose ZIP is in the
 * service area and who has not had it yet. Each row is claimed first (notified_at set where it is still empty), so
 * nobody gets it twice. People outside the service area are not emailed (it would not be true for them).
 */
export async function emailWaitlistOpen(limit: number): Promise<number> {
  const supabase = createServiceClient();
  const settings = await getSettings();
  const zips = settings.service_area_zips;
  if (!zips.length) return 0;
  const { data } = await supabase
    .from("waitlist")
    .select("id, name, email, zip, language")
    .is("notified_at", null)
    .in("zip", zips)
    .order("created_at")
    .limit(limit);
  let sent = 0;
  for (const w of data ?? []) {
    const { data: claimed } = await supabase
      .from("waitlist")
      .update({ notified_at: new Date().toISOString() })
      .eq("id", w.id)
      .is("notified_at", null)
      .select("id")
      .maybeSingle();
    if (!claimed) continue;
    const locale: Locale = toLocale(w.language);
    const t = translator(locale, "email");
    await sendEmail({
      to: w.email,
      subject: t("subjWaitlistOpen"),
      template: "customer-waitlist-open",
      react: createElement(CustomerWaitlistOpen, {
        firstName: firstNameOf(w.name, t("there")),
        perBag: formatCents(settings.per_bag_cents),
        bookUrl: `${env.marketingUrl}/#get-started`,
        locale,
      }),
    });
    sent++;
  }
  return sent;
}

/**
 * Adds someone to the waitlist. One row per email (case-insensitive): signing up again updates the name, ZIP,
 * language and reason, and makes them due the opening email again. The admins are emailed about new sign-ups only.
 */
export async function joinWaitlist(input: { name: string | null; email: string; zip: string; language: Locale; source: WaitlistSource; channel?: string }): Promise<{ ok: boolean; isNew: boolean }> {
  const supabase = createServiceClient();
  const email = input.email.trim().toLowerCase();
  const row = { name: input.name, zip: input.zip, language: input.language, source: input.source, updated_at: new Date().toISOString(), notified_at: null };

  const update = async () => {
    const { data, error } = await supabase.from("waitlist").update(row).ilike("email", ilikeExact(email)).select("id");
    if (error) throw new Error(error.message);
    return (data?.length ?? 0) > 0;
  };

  try {
    if (await update()) return { ok: true, isNew: false };
    // The advertising tag (src/lib/channel.ts) is stored with the first sign-up only: signing up again later does
    // not move the person to another channel.
    const { error } = await supabase.from("waitlist").insert({ email, ...row, channel: input.channel ?? "direct" });
    if (error?.code === "23505") {
      // Someone signed up with the same email at the same moment: update that row instead.
      await update();
      return { ok: true, isNew: false };
    }
    if (error) throw new Error(error.message);
  } catch (e) {
    console.error("[waitlist] save failed", e instanceof Error ? e.message : e);
    return { ok: false, isNew: false };
  }

  const settings = await getSettings();
  for (const admin of settings.admin_emails) {
    await sendEmail({
      to: admin,
      subject: `Waitlist sign-up: ${input.name ? `${input.name}, ` : ""}ZIP ${input.zip}${input.source === "not_open" ? " (booking not open yet)" : " (outside the service area)"}`,
      template: "admin-waitlist-join",
      react: createElement(AdminWaitlistJoin, { name: input.name, email, zip: input.zip, language: input.language, source: input.source }),
    });
  }
  return { ok: true, isNew: true };
}

import "server-only";
import { createElement } from "react";
import { createLoginLink, LINK_TTL_MINUTES } from "@/lib/auth/links";
import { sendEmail } from "@/lib/email/send";
import { env } from "@/lib/env";
import { getSettings, setSetting } from "@/lib/settings";
import { createServiceClient } from "@/lib/supabase/service";
import type { Database } from "@/lib/supabase/database.types";
import ApplicationApproved from "@/emails/application-approved";
import ApplicationNeedsInfo from "@/emails/application-needs-info";
import ApplicationRejected from "@/emails/application-rejected";
import RunnerBankReminder from "@/emails/runner-bank-reminder";
import { BANK_REMINDER_HOURS, bankReminderDue } from "@/lib/bank-step";
import { toLocale } from "@/i18n/config";
import { translator } from "@/i18n/translate";

type RunnerStatus = Database["public"]["Enums"]["runner_status"];

export function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] || "there";
}

export async function logRunnerEvent(e: {
  runnerId: string;
  eventType: string;
  from?: RunnerStatus | null;
  to?: RunnerStatus | null;
  note?: string | null;
  actorId?: string | null;
}) {
  const supabase = createServiceClient();
  const { error } = await supabase.from("runner_events").insert({
    runner_id: e.runnerId,
    event_type: e.eventType,
    from_status: e.from ?? null,
    to_status: e.to ?? null,
    note: e.note ?? null,
    actor_id: e.actorId ?? null,
  });
  if (error) console.error("[runner_events] insert failed", error.message);
}

/**
 * Linen Concierges who can take orders: approved and with a Stripe account that can receive transfers
 * (runners.stripe_ready). Launch gating counts these, because an approved Linen Concierge who has not finished
 * Stripe setup cannot accept orders.
 */
export async function countReadyRunners(): Promise<number> {
  const supabase = createServiceClient();
  const { count } = await supabase
    .from("runners")
    .select("id", { count: "exact", head: true })
    .eq("status", "approved")
    .eq("stripe_ready", true);
  return count ?? 0;
}

/**
 * Launch gating (playbook Section 4): once launch_runner_threshold Linen Concierges are approved and set up with Stripe,
 * launch_ready turns on and orders queued as waiting_for_runners are released to pending so Linen Concierges can accept them.
 */
export async function refreshLaunchReady(actorId?: string | null) {
  const supabase = createServiceClient();
  const settings = await getSettings();
  const count = await countReadyRunners();
  const ready = count >= settings.launch_runner_threshold;
  if (ready !== settings.launch_ready) await setSetting("launch_ready", ready);

  if (ready) {
    const { data: released } = await supabase
      .from("orders")
      .update({ status: "pending" })
      .eq("status", "waiting_for_runners")
      .select("*");
    if (released?.length) {
      await supabase.from("order_events").insert(
        released.map((o) => ({
          order_id: o.id,
          event_type: "status_change" as const,
          from_status: "waiting_for_runners" as const,
          to_status: "pending" as const,
          note: "Released to Linen Concierges: launch threshold reached",
          actor_id: actorId ?? null,
        })),
      );
      // Tell Linen Concierges serving each ZIP that these orders are now open (imported here to avoid a module cycle).
      const { notifyRunnersOfNewOrder } = await import("@/lib/bookings");
      for (const order of released) await notifyRunnersOfNewOrder(order);
    }
  }
  return { ready, readyCount: count };
}

async function loadRunner(runnerId: string) {
  const supabase = createServiceClient();
  const { data, error } = await supabase.from("runners").select("*").eq("id", runnerId).single();
  if (error || !data) throw new Error("Linen Concierge not found");
  return data;
}

export async function approveRunner(runnerId: string, actorId: string) {
  const supabase = createServiceClient();
  const runner = await loadRunner(runnerId);
  if (runner.status === "approved") return { ok: true as const };

  const { error } = await supabase
    .from("runners")
    .update({ status: "approved", approved_at: new Date().toISOString(), approved_by: actorId, rejected_reason: null })
    .eq("id", runnerId);
  if (error) return { ok: false as const, message: error.message };

  // If this email already has an account (for example as a past customer), make it a Linen Concierge account.
  if (runner.profile_id) {
    await supabase.from("profiles").update({ role: "runner" }).eq("id", runner.profile_id).neq("role", "admin");
  } else {
    const { data: profile } = await supabase.from("profiles").select("id, role").ilike("email", runner.email).maybeSingle();
    if (profile) {
      await supabase.from("runners").update({ profile_id: profile.id }).eq("id", runnerId);
      if (profile.role !== "admin") await supabase.from("profiles").update({ role: "runner" }).eq("id", profile.id);
    }
  }

  await logRunnerEvent({ runnerId, eventType: "approved", from: runner.status, to: "approved", actorId });

  // The first sign-in lands on the "Get ready to earn" checklist, whose one button adds the bank account (item 17).
  const link = await createLoginLink({ email: runner.email, purpose: "runner", redirectTo: "/concierge/get-ready" });
  // Linen Concierge emails go out in the language the Linen Concierge applied in.
  const locale = toLocale(runner.language);
  await sendEmail({
    to: runner.email,
    subject: translator(locale, "email")("subjApproved"),
    template: "application-approved",
    relatedRunnerId: runnerId,
    react: createElement(ApplicationApproved, {
      firstName: firstName(runner.name),
      signInUrl: link.url,
      ttlMinutes: LINK_TTL_MINUTES.runner,
      runnerLoginUrl: `${env.appUrl}/concierge/login`,
      locale,
    }),
  });

  await refreshLaunchReady(actorId);
  return { ok: true as const };
}

export async function requestRunnerInfo(runnerId: string, actorId: string, note: string) {
  const supabase = createServiceClient();
  const runner = await loadRunner(runnerId);
  const { error } = await supabase.from("runners").update({ status: "needs_info" }).eq("id", runnerId);
  if (error) return { ok: false as const, message: error.message };
  await logRunnerEvent({ runnerId, eventType: "info_requested", from: runner.status, to: "needs_info", note, actorId });
  const locale = toLocale(runner.language);
  await sendEmail({
    to: runner.email,
    subject: translator(locale, "email")("subjNeedsInfo"),
    template: "application-needs-info",
    relatedRunnerId: runnerId,
    react: createElement(ApplicationNeedsInfo, { firstName: firstName(runner.name), note, locale }),
  });
  return { ok: true as const };
}

export async function rejectRunner(runnerId: string, actorId: string, reason: string | null) {
  const supabase = createServiceClient();
  const runner = await loadRunner(runnerId);
  const { error } = await supabase
    .from("runners")
    .update({ status: "rejected", rejected_reason: reason })
    .eq("id", runnerId);
  if (error) return { ok: false as const, message: error.message };
  await logRunnerEvent({ runnerId, eventType: "rejected", from: runner.status, to: "rejected", note: reason, actorId });
  const locale = toLocale(runner.language);
  await sendEmail({
    to: runner.email,
    subject: translator(locale, "email")("subjRejected"),
    template: "application-rejected",
    relatedRunnerId: runnerId,
    react: createElement(ApplicationRejected, { firstName: firstName(runner.name), reason, locale }),
  });
  if (runner.status === "approved") await refreshLaunchReady(actorId);
  return { ok: true as const };
}

/** Admin status change without an email (used for suspend and reinstate). */
export async function setRunnerStatus(runnerId: string, actorId: string, to: RunnerStatus, note?: string | null) {
  const supabase = createServiceClient();
  const runner = await loadRunner(runnerId);
  if (runner.status === to) return { ok: true as const };
  const patch: Database["public"]["Tables"]["runners"]["Update"] = { status: to };
  if (to === "approved" && !runner.approved_at) {
    patch.approved_at = new Date().toISOString();
    patch.approved_by = actorId;
  }
  const { error } = await supabase.from("runners").update(patch).eq("id", runnerId);
  if (error) return { ok: false as const, message: error.message };
  await logRunnerEvent({ runnerId, eventType: "status_changed", from: runner.status, to, note: note ?? null, actorId });
  if (runner.status === "approved" || to === "approved") await refreshLaunchReady(actorId);
  return { ok: true as const };
}

/** Short-lived signed URL for viewing a private Linen Concierge document. */
export async function signedDocumentUrl(storagePath: string, seconds = 600) {
  const supabase = createServiceClient();
  const { data } = await supabase.storage.from("runner-docs").createSignedUrl(storagePath, seconds);
  return data?.signedUrl ?? null;
}

/**
 * Item 17: emails each approved Linen Concierge whose bank account is still missing, once 24 hours after approval and
 * once at 72 hours, then stops. Run by the same 15 minute scheduled check as the admin alerts. Each reminder is
 * claimed with a conditional update on bank_reminders_sent, so overlapping runs never send it twice.
 */
export async function remindRunnersBankAccount(now = new Date()): Promise<{ checked: number; reminded: string[] }> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("runners")
    .select("id, name, email, status, language, approved_at, stripe_ready, bank_reminders_sent, bank_reminder_at")
    .eq("status", "approved")
    .lt("bank_reminders_sent", BANK_REMINDER_HOURS.length)
    .not("approved_at", "is", null)
    .lte("approved_at", new Date(now.getTime() - BANK_REMINDER_HOURS[0] * 3600_000).toISOString())
    .limit(500);
  if (error) throw new Error(`Could not load Linen Concierges for bank reminders: ${error.message}`);

  const reminded: string[] = [];
  for (const r of data ?? []) {
    const due = bankReminderDue(r, now);
    if (!due) continue;
    const { data: claimed } = await supabase
      .from("runners")
      .update({ bank_reminders_sent: due, bank_reminder_at: now.toISOString() })
      .eq("id", r.id)
      .eq("bank_reminders_sent", due - 1)
      .select("id")
      .maybeSingle();
    if (!claimed) continue;
    const locale = toLocale(r.language);
    await sendEmail({
      to: r.email,
      subject: translator(locale, "email")("subjBankReminder"),
      template: "runner-bank-reminder",
      relatedRunnerId: r.id,
      react: createElement(RunnerBankReminder, {
        firstName: firstName(r.name),
        loginUrl: `${env.appUrl}/concierge/login?lang=${locale}`,
        locale,
      }),
    });
    await logRunnerEvent({ runnerId: r.id, eventType: "bank_reminder", note: `Bank account reminder ${due} of ${BANK_REMINDER_HOURS.length} emailed` });
    reminded.push(r.id);
  }
  return { checked: data?.length ?? 0, reminded };
}

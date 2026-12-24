import "server-only";
import { createElement } from "react";
import ApplicationFinish from "@/emails/application-finish";
import { toLocale } from "@/i18n/config";
import { translator } from "@/i18n/translate";
import { finishApplicationUrl } from "@/lib/application-access";
import { APPLICATION_STEP_KEY, FINISH_REMINDER_HOURS, FINISH_REMINDERS_KEY, finishReminderDue } from "@/lib/application-steps";
import { sendEmail } from "@/lib/email/send";
import { firstName, logRunnerEvent } from "@/lib/runners";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * Emails people who saved step 1 of the Linen Concierge application and have not finished step 2: once 24 hours
 * after step 1 and once 72 hours after, then never again (LAUNCH_PLAN.md section 18). Called by the scheduled job
 * (/api/cron/unaccepted-orders). The count is kept in the row's agreements JSON, so no schema change is needed.
 */
export async function remindUnfinishedApplications(now = new Date()): Promise<{ checked: number; reminded: string[] }> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("runners")
    .select("id, name, email, language, created_at, agreements")
    .eq("status", "needs_info")
    .eq(`agreements->>${APPLICATION_STEP_KEY}`, "started")
    .lte("created_at", new Date(now.getTime() - FINISH_REMINDER_HOURS[0] * 3600_000).toISOString())
    .limit(500);
  if (error) throw new Error(`Could not load unfinished applications: ${error.message}`);

  const reminded: string[] = [];
  for (const r of data ?? []) {
    const due = finishReminderDue(r, now);
    if (!due) continue;
    const before = r.agreements && typeof r.agreements === "object" && !Array.isArray(r.agreements) ? (r.agreements as Record<string, unknown>) : {};
    // Record the reminder before sending, and only if the application is still unfinished, so two runs never both send it.
    const { data: claimed } = await supabase
      .from("runners")
      .update({ agreements: { ...before, [FINISH_REMINDERS_KEY]: due } })
      .eq("id", r.id)
      .eq("status", "needs_info")
      .eq(`agreements->>${APPLICATION_STEP_KEY}`, "started")
      .select("id")
      .maybeSingle();
    if (!claimed) continue;
    const locale = toLocale(r.language);
    await sendEmail({
      to: r.email,
      subject: translator(locale, "email")("subjFinishReminder"),
      template: "application-finish-reminder",
      relatedRunnerId: r.id,
      react: createElement(ApplicationFinish, { firstName: firstName(r.name), finishUrl: finishApplicationUrl(r.id, locale), reminder: true, locale }),
    });
    await logRunnerEvent({ runnerId: r.id, eventType: "finish_reminder", note: `Finish your application reminder ${due} of ${FINISH_REMINDER_HOURS.length} emailed` });
    reminded.push(r.id);
  }
  return { checked: data?.length ?? 0, reminded };
}

import "server-only";
import { createElement } from "react";
import ApplicationFinish from "@/emails/application-finish";
import { toLocale } from "@/i18n/config";
import { translator } from "@/i18n/translate";
import { finishApplicationUrl } from "@/lib/application-access";
import { isApplicationStarted } from "@/lib/application-steps";
import { sendEmail } from "@/lib/email/send";
import { firstName, logRunnerEvent } from "@/lib/runners";
import { createServiceClient } from "@/lib/supabase/service";

type Result = { ok: true; emailed: boolean } | { ok: false; message: string };

async function load(runnerId: string) {
  const { data } = await createServiceClient().from("runners").select("id, name, email, language, status, agreements").eq("id", runnerId).maybeSingle();
  return data;
}

async function emailFinishLink(r: { id: string; name: string; email: string; language: string | null }) {
  const locale = toLocale(r.language);
  await sendEmail({
    to: r.email,
    subject: translator(locale, "email")("subjFinish"),
    template: "application-finish",
    relatedRunnerId: r.id,
    react: createElement(ApplicationFinish, { firstName: firstName(r.name), finishUrl: finishApplicationUrl(r.id, locale), locale }),
  });
}

/**
 * Admin: email a step 1 applicant their own link to finish again. If they had been turned down by mistake,
 * this also opens the application again, because the link only works on an open application.
 */
export async function sendFinishLink(runnerId: string, actorId: string): Promise<Result> {
  const r = await load(runnerId);
  if (!r) return { ok: false, message: "Applicant not found." };
  if (!isApplicationStarted(r.agreements)) return { ok: false, message: "This person already finished the application, so there is no link to send." };
  if (r.status !== "needs_info") {
    if (r.status !== "rejected") return { ok: false, message: "This application is not open." };
    const { error } = await createServiceClient().from("runners").update({ status: "needs_info", rejected_reason: null }).eq("id", runnerId);
    if (error) return { ok: false, message: error.message };
    await logRunnerEvent({ runnerId, eventType: "reopened", from: "rejected", to: "needs_info", note: "Opened again by admin", actorId });
  }
  await emailFinishLink(r);
  await logRunnerEvent({ runnerId, eventType: "finish_link_sent", note: "Link to finish emailed again by admin", actorId });
  return { ok: true, emailed: true };
}

/**
 * Admin: undo a "turn down". A step 1 applicant goes back to open and is emailed their link to finish.
 * A finished application goes back to waiting for a decision, and nobody is emailed.
 */
export async function reopenApplication(runnerId: string, actorId: string): Promise<Result> {
  const r = await load(runnerId);
  if (!r) return { ok: false, message: "Applicant not found." };
  if (r.status !== "rejected") return { ok: false, message: "Only an application that was turned down can be opened again." };
  if (isApplicationStarted(r.agreements)) return sendFinishLink(runnerId, actorId);
  const { error } = await createServiceClient().from("runners").update({ status: "pending", rejected_reason: null }).eq("id", runnerId);
  if (error) return { ok: false, message: error.message };
  await logRunnerEvent({ runnerId, eventType: "reopened", from: "rejected", to: "pending", note: "Opened again by admin", actorId });
  return { ok: true, emailed: false };
}

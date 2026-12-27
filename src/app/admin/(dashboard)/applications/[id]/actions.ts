import "server-only";

import { fail, runAction, succeed, type ActionResult } from "@/lib/action-result";
import { requireAdmin } from "@/lib/auth/session";
import { reopenApplication, sendFinishLink } from "@/lib/application-admin";
import { approveRunner, rejectRunner, requestRunnerInfo } from "@/lib/runners";


function finish(result: { ok: boolean; message?: string }, notice: string): never {
  if (result.ok) succeed(notice);
  fail(result.message ?? "Something went wrong.");
}

export async function approveAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const runnerId = String(formData.get("runner_id"));
  return runAction(async () => {
    const { profileId } = await requireAdmin();
    finish(await approveRunner(runnerId, profileId), "Approved. The Linen Concierge was emailed a sign-in link.");
  });
}

export async function requestInfoAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const runnerId = String(formData.get("runner_id"));
  return runAction(async () => {
    const { profileId } = await requireAdmin();
    const note = String(formData.get("note") ?? "").trim();
    if (!note) fail("Write what information you need first.");
    finish(await requestRunnerInfo(runnerId, profileId, note), "Request sent to the applicant.");
  });
}

export async function rejectAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const runnerId = String(formData.get("runner_id"));
  return runAction(async () => {
    const { profileId } = await requireAdmin();
    // The screen asks "are you sure" with a check box, so one wrong tap cannot turn a person down.
    if (formData.get("sure") !== "on") fail("Nothing was sent. To turn this person down, check the \"Yes, I am sure\" box first.");
    const reason = String(formData.get("reason") ?? "").trim() || null;
    finish(await rejectRunner(runnerId, profileId, reason), "This person was turned down and emailed. You can undo it on this page.");
  });
}

export async function sendLinkAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const runnerId = String(formData.get("runner_id"));
  return runAction(async () => {
    const { profileId } = await requireAdmin();
    finish(await sendFinishLink(runnerId, profileId), "Done. They were emailed their link to finish.");
  });
}

export async function reopenAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const runnerId = String(formData.get("runner_id"));
  return runAction(async () => {
    const { profileId } = await requireAdmin();
    const result = await reopenApplication(runnerId, profileId);
    finish(result, result.ok && result.emailed ? "Opened again. They were emailed their link to finish." : "Opened again. Nobody was emailed.");
  });
}

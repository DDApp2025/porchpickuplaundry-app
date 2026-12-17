import "server-only";

import { fail, runAction, succeed, type ActionResult } from "@/lib/action-result";
import { requireAdmin } from "@/lib/auth/session";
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
    const reason = String(formData.get("reason") ?? "").trim() || null;
    finish(await rejectRunner(runnerId, profileId, reason), "Application rejected. The applicant was emailed.");
  });
}

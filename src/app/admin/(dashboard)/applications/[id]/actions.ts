"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth/session";
import { approveRunner, rejectRunner, requestRunnerInfo } from "@/lib/runners";

function done(runnerId: string, result: { ok: boolean; message?: string }, notice: string) {
  revalidatePath("/admin/applications");
  revalidatePath(`/admin/applications/${runnerId}`);
  const q = result.ok ? `notice=${encodeURIComponent(notice)}` : `error=${encodeURIComponent(result.message ?? "Something went wrong.")}`;
  redirect(`/admin/applications/${runnerId}?${q}`);
}

export async function approveAction(formData: FormData) {
  const { profileId } = await requireAdmin();
  const runnerId = String(formData.get("runner_id"));
  done(runnerId, await approveRunner(runnerId, profileId), "Approved. The Runner was emailed a sign-in link.");
}

export async function requestInfoAction(formData: FormData) {
  const { profileId } = await requireAdmin();
  const runnerId = String(formData.get("runner_id"));
  const note = String(formData.get("note") ?? "").trim();
  if (!note) redirect(`/admin/applications/${runnerId}?error=${encodeURIComponent("Write what information you need first.")}`);
  done(runnerId, await requestRunnerInfo(runnerId, profileId, note), "Request sent to the applicant.");
}

export async function rejectAction(formData: FormData) {
  const { profileId } = await requireAdmin();
  const runnerId = String(formData.get("runner_id"));
  const reason = String(formData.get("reason") ?? "").trim() || null;
  done(runnerId, await rejectRunner(runnerId, profileId, reason), "Application rejected. The applicant was emailed.");
}

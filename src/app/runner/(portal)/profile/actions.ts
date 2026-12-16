"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireRunner } from "@/lib/auth/session";
import { logRunnerEvent } from "@/lib/runners";
import { AREA_NAMES, areaForZip, groupZipsByArea } from "@/lib/service-areas";
import { getSettings } from "@/lib/settings";
import { createServiceClient } from "@/lib/supabase/service";
import { checkUpload } from "@/lib/uploads";

function back(q: { notice?: string; error?: string }): never {
  revalidatePath("/runner/profile");
  revalidatePath("/runner");
  const key = q.error ? "error" : "notice";
  redirect(`/runner/profile?${key}=${encodeURIComponent((q.error ?? q.notice) as string)}`);
}

const detailsSchema = z.object({
  phone: z.string().trim().refine((v) => v.replace(/\D/g, "").length >= 10, { error: "Please enter a 10 digit phone number." }),
  areas: z.array(z.enum(AREA_NAMES)).min(1, { error: "Pick at least one area you can serve." }),
  payout_method: z.enum(["zelle", "venmo"], { error: "Please choose Zelle or Venmo." }),
  payout_handle: z.string().trim().min(1, { error: "Please enter your Zelle email or phone, or Venmo username." }).max(80),
});

export async function updateDetailsAction(formData: FormData) {
  const { userId, runner } = await requireRunner();
  const parsed = detailsSchema.safeParse({
    phone: formData.get("phone"),
    areas: formData.getAll("areas").map(String),
    payout_method: formData.get("payout_method"),
    payout_handle: formData.get("payout_handle"),
  });
  if (!parsed.success) back({ error: parsed.error.issues[0]?.message ?? "Please check the form." });
  const input = parsed.data;

  // Only rewrite the ZIP list when the area choice changed, so ZIPs an admin set by hand are kept.
  const currentAreas = new Set(runner.service_zips.map(areaForZip));
  const sameAreas = currentAreas.size === input.areas.length && input.areas.every((a) => currentAreas.has(a));
  let serviceZips = runner.service_zips;
  if (!sameAreas) {
    const groups = groupZipsByArea((await getSettings()).service_area_zips);
    serviceZips = Array.from(new Set(input.areas.flatMap((a) => groups[a])));
  }

  const service = createServiceClient();
  const { error } = await service
    .from("runners")
    .update({ phone: input.phone, service_zips: serviceZips, payout_method: input.payout_method, payout_handle: input.payout_handle })
    .eq("id", runner.id);
  if (error) back({ error: "We could not save your changes. Please try again." });

  const changed: string[] = [];
  if (input.phone !== runner.phone) changed.push("phone");
  if (!sameAreas) changed.push(`areas: ${input.areas.join(", ")}`);
  if (input.payout_method !== runner.payout_method || input.payout_handle !== runner.payout_handle) changed.push("payout method");
  if (changed.length) {
    await logRunnerEvent({ runnerId: runner.id, eventType: "profile_updated", note: `Runner updated ${changed.join("; ")}`, actorId: userId });
  }
  back({ notice: "Saved." });
}

async function uploadDoc(runnerId: string, type: "insurance_card" | "w9", file: FormDataEntryValue | null) {
  if (!(file instanceof File) || file.size === 0) return { ok: false as const, message: "Please choose a file." };
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const check = checkUpload(file, head);
  if (!check.ok) return { ok: false as const, message: check.message };
  const service = createServiceClient();
  const path = `${runnerId}/${type}-${randomUUID()}.${check.ext}`;
  const { error } = await service.storage.from("runner-docs").upload(path, file, { contentType: check.mime, upsert: false });
  if (error) return { ok: false as const, message: "We could not upload the file. Please try again." };
  await service.from("runner_documents").insert({
    runner_id: runnerId,
    type,
    storage_path: path,
    original_filename: file.name.slice(0, 200),
    mime_type: check.mime,
  });
  return { ok: true as const };
}

const insuranceSchema = z.object({
  carrier: z.string().trim().min(1, { error: "Please enter your insurance company." }).max(120),
  policy: z.string().trim().min(1, { error: "Please enter your policy number." }).max(40),
  expires: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Please enter the expiration date." })
    .refine((v) => new Date(`${v}T23:59:59`) >= new Date(), { error: "That insurance looks expired. Please check the date." }),
});

export async function updateInsuranceAction(formData: FormData) {
  const { userId, runner } = await requireRunner();
  const parsed = insuranceSchema.safeParse({
    carrier: formData.get("insurance_carrier"),
    policy: formData.get("insurance_policy"),
    expires: formData.get("insurance_expires"),
  });
  if (!parsed.success) back({ error: parsed.error.issues[0]?.message ?? "Please check the form." });

  const upload = await uploadDoc(runner.id, "insurance_card", formData.get("insurance_card"));
  if (!upload.ok) back({ error: upload.message });

  const service = createServiceClient();
  await service
    .from("runners")
    .update({ insurance: { carrier: parsed.data.carrier, policy_number: parsed.data.policy, expires_on: parsed.data.expires } })
    .eq("id", runner.id);
  await logRunnerEvent({
    runnerId: runner.id,
    eventType: "insurance_updated",
    note: `New insurance card uploaded, expires ${parsed.data.expires}`,
    actorId: userId,
  });
  back({ notice: "Insurance updated. We will review the new card." });
}

export async function uploadW9Action(formData: FormData) {
  const { userId, runner } = await requireRunner();
  const upload = await uploadDoc(runner.id, "w9", formData.get("w9"));
  if (!upload.ok) back({ error: upload.message });
  await logRunnerEvent({ runnerId: runner.id, eventType: "w9_uploaded", note: "W-9 uploaded by Runner", actorId: userId });
  back({ notice: "W-9 uploaded. Thank you." });
}

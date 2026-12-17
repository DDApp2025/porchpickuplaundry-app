"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getT } from "@/i18n/server";
import type { Translator } from "@/i18n/translate";
import { requireRunner } from "@/lib/auth/session";
import { logRunnerEvent } from "@/lib/runners";
import { AREA_NAMES, areaForZip, groupZipsByArea } from "@/lib/service-areas";
import { getSettings } from "@/lib/settings";
import { createServiceClient } from "@/lib/supabase/service";
import { checkUpload } from "@/lib/uploads";

function back(q: { notice?: string; error?: string }): never {
  revalidatePath("/concierge/profile");
  revalidatePath("/concierge");
  const key = q.error ? "error" : "notice";
  redirect(`/concierge/profile?${key}=${encodeURIComponent((q.error ?? q.notice) as string)}`);
}

type T = Translator<"runner">;

const detailsSchema = (t: T) =>
  z.object({
    phone: z.string().trim().refine((v) => v.replace(/\D/g, "").length >= 10, { error: t("errPhone") }),
    areas: z.array(z.enum(AREA_NAMES)).min(1, { error: t("errAreas") }),
  });

export async function updateDetailsAction(formData: FormData) {
  const { userId, runner } = await requireRunner();
  const t = await getT("runner");
  const parsed = detailsSchema(t).safeParse({
    phone: formData.get("phone"),
    areas: formData.getAll("areas").map(String),
  });
  if (!parsed.success) back({ error: parsed.error.issues[0]?.message ?? t("errCheckForm") });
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
    .update({ phone: input.phone, service_zips: serviceZips })
    .eq("id", runner.id);
  if (error) back({ error: t("errSave") });

  const changed: string[] = [];
  if (input.phone !== runner.phone) changed.push("phone");
  if (!sameAreas) changed.push(`areas: ${input.areas.join(", ")}`);
  if (changed.length) {
    await logRunnerEvent({ runnerId: runner.id, eventType: "profile_updated", note: `Linen Concierge updated ${changed.join("; ")}`, actorId: userId });
  }
  back({ notice: t("saved") });
}

async function uploadDoc(t: T, runnerId: string, type: "insurance_card", file: FormDataEntryValue | null) {
  if (!(file instanceof File) || file.size === 0) return { ok: false as const, message: t("errChooseFile") };
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const check = checkUpload(file, head);
  if (!check.ok) return { ok: false as const, message: check.message };
  const service = createServiceClient();
  const path = `${runnerId}/${type}-${randomUUID()}.${check.ext}`;
  const { error } = await service.storage.from("runner-docs").upload(path, file, { contentType: check.mime, upsert: false });
  if (error) return { ok: false as const, message: t("errUpload") };
  await service.from("runner_documents").insert({
    runner_id: runnerId,
    type,
    storage_path: path,
    original_filename: file.name.slice(0, 200),
    mime_type: check.mime,
  });
  return { ok: true as const };
}

const insuranceSchema = (t: T) =>
  z.object({
    carrier: z.string().trim().min(1, { error: t("errCarrier") }).max(120),
    policy: z.string().trim().min(1, { error: t("errPolicy") }).max(40),
    expires: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, { error: t("errExpires") })
      .refine((v) => new Date(`${v}T23:59:59`) >= new Date(), { error: t("errExpired") }),
  });

export async function updateInsuranceAction(formData: FormData) {
  const { userId, runner } = await requireRunner();
  const t = await getT("runner");
  const parsed = insuranceSchema(t).safeParse({
    carrier: formData.get("insurance_carrier"),
    policy: formData.get("insurance_policy"),
    expires: formData.get("insurance_expires"),
  });
  if (!parsed.success) back({ error: parsed.error.issues[0]?.message ?? t("errCheckForm") });

  const upload = await uploadDoc(t, runner.id, "insurance_card", formData.get("insurance_card"));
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
  back({ notice: t("insuranceUpdated") });
}

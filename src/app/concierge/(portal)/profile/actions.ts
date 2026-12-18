"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getT } from "@/i18n/server";
import type { Translator } from "@/i18n/translate";
import { requireRunner } from "@/lib/auth/session";
import { logRunnerEvent } from "@/lib/runners";
import { TRAVEL_MILES_CHOICES } from "@/lib/distance";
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
    travel_miles: z.coerce
      .number({ error: t("errTravel") })
      .refine((n) => (TRAVEL_MILES_CHOICES as readonly number[]).includes(n), { error: t("errTravel") }),
  });

export async function updateDetailsAction(formData: FormData) {
  const { userId, runner } = await requireRunner();
  const t = await getT("runner");
  const parsed = detailsSchema(t).safeParse({
    phone: formData.get("phone"),
    travel_miles: formData.get("travel_miles"),
  });
  if (!parsed.success) back({ error: parsed.error.issues[0]?.message ?? t("errCheckForm") });
  const input = parsed.data;

  const service = createServiceClient();
  const { error } = await service
    .from("runners")
    .update({ phone: input.phone, travel_miles: input.travel_miles })
    .eq("id", runner.id);
  if (error) back({ error: t("errSave") });

  const changed: string[] = [];
  if (input.phone !== runner.phone) changed.push("phone");
  if (input.travel_miles !== runner.travel_miles) changed.push(`travel distance: ${runner.travel_miles} to ${input.travel_miles} miles`);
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

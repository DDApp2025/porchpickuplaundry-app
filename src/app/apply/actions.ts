"use server";

import { randomUUID } from "node:crypto";
import { createElement } from "react";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { CHANNEL_COOKIE, channelFrom } from "@/lib/channel";
import { alertAdminsNewApplication } from "@/lib/admin-alerts";
import { sendEmail } from "@/lib/email/send";
import { firstName, logRunnerEvent } from "@/lib/runners";
import { createServiceClient } from "@/lib/supabase/service";
import { normalizeZip } from "@/lib/service-areas";
import { checkUpload } from "@/lib/uploads";
import ApplicationReceived from "@/emails/application-received";
import { getLocale } from "@/i18n/server";
import { translator, type Translator } from "@/i18n/translate";
import { saveRunnerLanguage } from "@/lib/language";
import { buildApplicationSchema, DOCUMENT_FIELDS, type ApplyState } from "./schema";

const TEXT_FIELDS = [
  "name", "email", "phone", "street", "city", "state", "zip", "travel_miles",
  "vehicle_make", "vehicle_model", "vehicle_year", "vehicle_plate",
  "dl_number", "dl_state", "dl_expires",
  "insurance_carrier", "insurance_policy", "insurance_expires",
  "washer_brand", "washer_type", "dryer_brand", "dryer_type",
  "ref_name", "ref_phone", "ref_relationship",
  "confirm_age", "confirm_equipment", "consent_verify", "agree_ic", "agree_terms",
] as const;

// checkUpload (src/lib/uploads.ts) returns English text. Each message is shown in the applicant's language
// by matching it to an "apply" key; anything unexpected gets a general file message.
const UPLOAD_MESSAGES: Record<string, Parameters<Translator<"apply">>[0]> = {
  "The file is empty.": "fileEmpty",
  "Each file must be 10 MB or smaller.": "fileTooBig",
  "The file name is missing or too long.": "fileNameMissing",
  "The file name contains characters we cannot accept.": "fileNameChars",
  "Please upload a JPG, PNG or PDF file.": "fileType",
  "That file name looks unsafe. Please rename the file and try again.": "fileNameUnsafe",
  "That file does not look like a real JPG, PNG or PDF.": "fileNotReal",
};

export async function submitApplication(_prev: ApplyState, formData: FormData): Promise<ApplyState> {
  const raw: Record<string, string | string[]> = {};
  for (const f of TEXT_FIELDS) {
    const v = formData.get(f);
    if (typeof v === "string" && v !== "") raw[f] = v;
  }

  const locale = await getLocale();
  const t = translator(locale, "apply");

  const fieldErrors: Record<string, string> = {};
  const parsed = buildApplicationSchema(t).safeParse(raw);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
  }

  // Check every document before writing anything.
  const files: { type: (typeof DOCUMENT_FIELDS)[number]["type"]; file: File; mime: string; ext: string }[] = [];
  for (const doc of DOCUMENT_FIELDS) {
    const file = formData.get(doc.field);
    if (!(file instanceof File) || file.size === 0) {
      fieldErrors[doc.field] = t(doc.missing);
      continue;
    }
    const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    const check = checkUpload(file, head);
    if (!check.ok) {
      fieldErrors[doc.field] = t(UPLOAD_MESSAGES[check.message] ?? "fileProblem");
      continue;
    }
    files.push({ type: doc.type, file, mime: check.mime, ext: check.ext });
  }

  const values = { ...raw };
  if (!parsed.success || Object.keys(fieldErrors).length > 0) {
    return {
      message: t("fixFields"),
      fieldErrors,
      values,
    };
  }

  const input = parsed.data;
  const supabase = createServiceClient();

  const { data: existing } = await supabase.from("runners").select("id, status").ilike("email", input.email).maybeSingle();
  if (existing) {
    return {
      message: existing.status === "rejected" ? t("alreadyRejected") : t("alreadyApplied"),
      fieldErrors: { email: t("emailExists") },
      values,
    };
  }

  const now = new Date().toISOString();
  const { data: runner, error: insertError } = await supabase
    .from("runners")
    .insert({
      name: input.name,
      email: input.email,
      phone: input.phone,
      home_address: { street: input.street, city: input.city, state: input.state, zip: input.zip },
      travel_miles: input.travel_miles,
      vehicle: { make: input.vehicle_make, model: input.vehicle_model, year: input.vehicle_year, plate: input.vehicle_plate.toUpperCase() },
      drivers_license: { number: input.dl_number, state: input.dl_state, expires_on: input.dl_expires },
      insurance: { carrier: input.insurance_carrier, policy_number: input.insurance_policy, expires_on: input.insurance_expires },
      washer: { brand: input.washer_brand, type: input.washer_type },
      dryer: { brand: input.dryer_brand, type: input.dryer_type },
      reference: { name: input.ref_name, phone: input.ref_phone, relationship: input.ref_relationship },
      agreements: {
        confirm_age: now,
        confirm_equipment: now,
        consent_verify: now,
        independent_contractor_agreement: now,
        terms_and_privacy: now,
      },
      status: "pending",
      // The visit's advertising tag (?src= on any page of the visit, src/lib/channel.ts), else "direct".
      channel: channelFrom(formData.get("src"), (await cookies()).get(CHANNEL_COOKIE)?.value),
    })
    .select("id")
    .single();

  if (insertError || !runner) {
    console.error("[apply] insert failed", insertError?.message);
    return { message: t("saveFailed"), values };
  }

  // Emails to this Linen Concierge go out in the language they applied in. Never throws.
  await saveRunnerLanguage(runner.id, locale);

  const uploaded: string[] = [];
  for (const f of files) {
    const path = `${runner.id}/${f.type}-${randomUUID()}.${f.ext}`;
    const { error: upError } = await supabase.storage
      .from("runner-docs")
      .upload(path, f.file, { contentType: f.mime, upsert: false });
    if (upError) {
      console.error("[apply] upload failed", upError.message);
      // Undo the partial application so the person can simply try again.
      if (uploaded.length) await supabase.storage.from("runner-docs").remove(uploaded);
      await supabase.from("runners").delete().eq("id", runner.id);
      return { message: t("uploadFailed"), values };
    }
    uploaded.push(path);
    await supabase.from("runner_documents").insert({
      runner_id: runner.id,
      type: f.type,
      storage_path: path,
      original_filename: f.file.name.slice(0, 200),
      mime_type: f.mime,
    });
  }

  await logRunnerEvent({ runnerId: runner.id, eventType: "application_submitted", to: "pending" });

  await sendEmail({
    to: input.email,
    subject: t("emailSubject"),
    template: "application-received",
    relatedRunnerId: runner.id,
    react: createElement(ApplicationReceived, { firstName: firstName(input.name), locale }),
  });

  await alertAdminsNewApplication({
    runnerId: runner.id,
    name: input.name,
    email: input.email,
    phone: input.phone,
    travelMiles: input.travel_miles,
    homeZip: normalizeZip(input.zip),
    documents: uploaded.length,
  });

  redirect("/apply/thanks");
}

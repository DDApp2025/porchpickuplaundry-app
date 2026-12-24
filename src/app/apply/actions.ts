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
import ApplicationFinish from "@/emails/application-finish";
import { alertAdminsApplicationStarted } from "@/lib/admin-alerts";
import { applicationTokenValid, finishApplicationPath, finishApplicationUrl } from "@/lib/application-access";
import { APPLICATION_STEP_KEY, FINISH_REMINDERS_KEY, isApplicationStarted } from "@/lib/application-steps";
import { getLocale } from "@/i18n/server";
import { translator, type Translator } from "@/i18n/translate";
import { saveRunnerLanguage } from "@/lib/language";
import { buildApplicationSchema, buildStartSchema, DOCUMENT_FIELDS, type ApplyState } from "./schema";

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

  // Step 2 of a two-step application: the form carries the application's id and access (see /apply/finish).
  // The email always comes from the saved step 1 row, never from the form.
  const rid = formData.get("rid");
  const finishing = typeof rid === "string" && rid !== "";
  let started: { id: string; email: string; status: string; agreements: unknown; channel: string } | null = null;
  if (finishing) {
    if (!applicationTokenValid(rid, formData.get("c") as string | null)) return { message: t("finishLinkInvalid"), values: raw };
    const { data: row } = await createServiceClient().from("runners").select("id, email, status, agreements, channel").eq("id", rid).maybeSingle();
    if (!row || row.status !== "needs_info" || !isApplicationStarted(row.agreements)) return { message: t("finishLinkInvalid"), values: raw };
    started = row;
    raw.email = row.email;
  }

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
  if (existing && existing.id !== started?.id) {
    return {
      message: existing.status === "rejected" ? t("alreadyRejected") : t("alreadyApplied"),
      fieldErrors: { email: t("emailExists") },
      values,
    };
  }

  const now = new Date().toISOString();
  const details = {
    name: input.name,
    phone: input.phone,
    home_address: { street: input.street, city: input.city, state: input.state, zip: input.zip },
    travel_miles: input.travel_miles,
    vehicle: { make: input.vehicle_make, model: input.vehicle_model, year: input.vehicle_year, plate: input.vehicle_plate.toUpperCase() },
    drivers_license: { number: input.dl_number, state: input.dl_state, expires_on: input.dl_expires },
    insurance: { carrier: input.insurance_carrier, policy_number: input.insurance_policy, expires_on: input.insurance_expires },
    washer: { brand: input.washer_brand, type: input.washer_type },
    dryer: { brand: input.dryer_brand, type: input.dryer_type },
    reference: { name: input.ref_name, phone: input.ref_phone, relationship: input.ref_relationship },
  };
  const signed = {
    confirm_age: now,
    confirm_equipment: now,
    consent_verify: now,
    independent_contractor_agreement: now,
    terms_and_privacy: now,
  };

  let runner: { id: string } | null = null;
  if (started) {
    // Step 2: the row exists already. It is filled in and moved to "pending" only after every document is stored (below).
    runner = { id: started.id };
  } else {
    const { data: inserted, error: insertError } = await supabase
      .from("runners")
      .insert({
        ...details,
        email: input.email,
        agreements: signed,
        status: "pending",
        // The visit's advertising tag (?src= on any page of the visit, src/lib/channel.ts), else "direct".
        channel: channelFrom(formData.get("src"), (await cookies()).get(CHANNEL_COOKIE)?.value),
      })
      .select("id")
      .single();
    if (insertError || !inserted) {
      console.error("[apply] insert failed", insertError?.message);
      return { message: t("saveFailed"), values };
    }
    runner = inserted;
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
      // Undo the partial application so the person can simply try again. A step 2 row stays as step 1 left it.
      if (uploaded.length) await supabase.storage.from("runner-docs").remove(uploaded);
      if (started) await supabase.from("runner_documents").delete().eq("runner_id", runner.id);
      else await supabase.from("runners").delete().eq("id", runner.id);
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

  if (started) {
    const before = started.agreements && typeof started.agreements === "object" ? (started.agreements as Record<string, unknown>) : {};
    const { error: finishError } = await supabase
      .from("runners")
      .update({ ...details, agreements: { ...before, ...signed, [APPLICATION_STEP_KEY]: "complete" }, status: "pending" })
      .eq("id", started.id);
    if (finishError) {
      console.error("[apply] finishing step 2 failed", finishError.message);
      await supabase.storage.from("runner-docs").remove(uploaded);
      await supabase.from("runner_documents").delete().eq("runner_id", started.id);
      return { message: t("saveFailed"), values };
    }
    await logRunnerEvent({ runnerId: runner.id, eventType: "application_submitted", from: "needs_info", to: "pending", note: "Step 2 of 2 finished" });
  } else {
    await logRunnerEvent({ runnerId: runner.id, eventType: "application_submitted", to: "pending" });
  }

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

/**
 * Step 1 of the two-step application (LAUNCH_PLAN.md section 18): saves the person with only name, phone, email
 * and home ZIP, emails them their own link to step 2, tells the admins, and sends them on to step 2.
 * A person who answers No to the washer and dryer or the car question is told what is needed and is not saved.
 */
export async function startApplication(_prev: ApplyState, formData: FormData): Promise<ApplyState> {
  const raw: Record<string, string> = {};
  for (const f of ["name", "email", "phone", "zip", "has_equipment", "has_car", "confirm_age", "agree_terms"] as const) {
    const v = formData.get(f);
    if (typeof v === "string" && v !== "") raw[f] = v;
  }

  const locale = await getLocale();
  const t = translator(locale, "apply");

  const parsed = buildStartSchema(t).safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { message: t("startFixFields"), fieldErrors, values: raw };
  }
  const input = parsed.data;
  if (input.has_equipment === "no" || input.has_car === "no") {
    return { message: t("startNotEligible"), notEligible: true, values: raw };
  }

  const supabase = createServiceClient();
  const sendFinishLink = async (runnerId: string, name: string, email: string) =>
    sendEmail({
      to: email,
      subject: translator(locale, "email")("subjFinish"),
      template: "application-finish",
      relatedRunnerId: runnerId,
      react: createElement(ApplicationFinish, { firstName: firstName(name), finishUrl: finishApplicationUrl(runnerId, locale), locale }),
    });

  const { data: existing } = await supabase.from("runners").select("id, name, email, status, agreements").ilike("email", input.email).maybeSingle();
  if (existing) {
    if (isApplicationStarted(existing.agreements)) {
      // Same person back again: email their link once more. The page never opens someone else's application.
      await sendFinishLink(existing.id, existing.name, existing.email);
      redirect("/apply/started");
    }
    return {
      message: existing.status === "rejected" ? t("alreadyRejected") : t("alreadyApplied"),
      fieldErrors: { email: t("emailExists") },
      values: raw,
    };
  }

  const now = new Date().toISOString();
  const { data: runner, error } = await supabase
    .from("runners")
    .insert({
      name: input.name,
      email: input.email,
      phone: input.phone,
      home_address: { zip: input.zip },
      agreements: { confirm_age: now, terms_and_privacy: now, [APPLICATION_STEP_KEY]: "started", [FINISH_REMINDERS_KEY]: 0 },
      status: "needs_info",
      channel: channelFrom(formData.get("src"), (await cookies()).get(CHANNEL_COOKIE)?.value),
    })
    .select("id, channel")
    .single();
  if (error || !runner) {
    console.error("[apply] step 1 insert failed", error?.message);
    return { message: t("saveFailed"), values: raw };
  }

  await saveRunnerLanguage(runner.id, locale);
  await logRunnerEvent({ runnerId: runner.id, eventType: "application_started", to: "needs_info", note: "Step 1 of 2 saved" });
  await sendFinishLink(runner.id, input.name, input.email);
  await alertAdminsApplicationStarted({
    runnerId: runner.id,
    name: input.name,
    email: input.email,
    phone: input.phone,
    homeZip: normalizeZip(input.zip),
    source: runner.channel,
    language: locale,
  });

  redirect(finishApplicationPath(runner.id));
}

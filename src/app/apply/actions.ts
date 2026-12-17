"use server";

import { randomUUID } from "node:crypto";
import { createElement } from "react";
import { redirect } from "next/navigation";
import { alertAdminsNewApplication } from "@/lib/admin-alerts";
import { sendEmail } from "@/lib/email/send";
import { firstName, logRunnerEvent } from "@/lib/runners";
import { groupZipsByArea } from "@/lib/service-areas";
import { getSettings } from "@/lib/settings";
import { createServiceClient } from "@/lib/supabase/service";
import { checkUpload } from "@/lib/uploads";
import ApplicationReceived from "@/emails/application-received";
import { applicationSchema, DOCUMENT_FIELDS, type ApplyState } from "./schema";

const TEXT_FIELDS = [
  "name", "email", "phone", "street", "city", "state", "zip",
  "vehicle_make", "vehicle_model", "vehicle_year", "vehicle_plate",
  "dl_number", "dl_state", "dl_expires",
  "insurance_carrier", "insurance_policy", "insurance_expires",
  "washer_brand", "washer_type", "dryer_brand", "dryer_type",
  "ref_name", "ref_phone", "ref_relationship",
  "confirm_age", "confirm_equipment", "consent_verify", "agree_ic", "agree_terms",
] as const;

export async function submitApplication(_prev: ApplyState, formData: FormData): Promise<ApplyState> {
  const raw: Record<string, string | string[]> = {};
  for (const f of TEXT_FIELDS) {
    const v = formData.get(f);
    if (typeof v === "string" && v !== "") raw[f] = v;
  }
  raw.areas = formData.getAll("areas").map(String);

  const fieldErrors: Record<string, string> = {};
  const parsed = applicationSchema.safeParse(raw);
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
      fieldErrors[doc.field] = `Please attach your ${doc.label.toLowerCase()}.`;
      continue;
    }
    const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    const check = checkUpload(file, head);
    if (!check.ok) {
      fieldErrors[doc.field] = check.message;
      continue;
    }
    files.push({ type: doc.type, file, mime: check.mime, ext: check.ext });
  }

  const values = { ...raw };
  if (!parsed.success || Object.keys(fieldErrors).length > 0) {
    return {
      message: "Please fix the highlighted fields. For safety, attached files must be chosen again.",
      fieldErrors,
      values,
    };
  }

  const input = parsed.data;
  const supabase = createServiceClient();
  const settings = await getSettings();
  const groups = groupZipsByArea(settings.service_area_zips);
  const serviceZips = Array.from(new Set(input.areas.flatMap((a) => groups[a])));

  const { data: existing } = await supabase.from("runners").select("id, status").ilike("email", input.email).maybeSingle();
  if (existing) {
    return {
      message:
        existing.status === "rejected"
          ? "We already have an application from this email. Reply to our last email if your situation has changed."
          : "We already have an application from this email. We will be in touch soon.",
      fieldErrors: { email: "An application with this email already exists." },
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
      service_zips: serviceZips,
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
        areas: input.areas,
      },
      status: "pending",
    })
    .select("id")
    .single();

  if (insertError || !runner) {
    console.error("[apply] insert failed", insertError?.message);
    return { message: "We could not save your application. Please try again in a few minutes.", values };
  }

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
      return { message: "We could not upload your documents. Please try again in a few minutes.", values };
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
    subject: "We received your Runner application",
    template: "application-received",
    relatedRunnerId: runner.id,
    react: createElement(ApplicationReceived, { firstName: firstName(input.name) }),
  });

  await alertAdminsNewApplication({
    runnerId: runner.id,
    name: input.name,
    email: input.email,
    phone: input.phone,
    areas: input.areas,
    documents: uploaded.length,
  });

  redirect("/apply/thanks");
}

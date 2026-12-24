import { z } from "zod";
import type { Translator } from "@/i18n/translate";
import { TRAVEL_MILES_CHOICES } from "@/lib/distance";

type T = Translator<"apply">;
type Key = Parameters<T>[0];

const currentYear = new Date().getFullYear();

/**
 * The application form's checks, with every message in the applicant's language. Built per request from
 * a translator for the "apply" namespace, so the messages follow the language the page is shown in.
 */
export function buildApplicationSchema(t: T) {
  const text = (required: Key, tooLong: Key, max = 120) =>
    z
      .string({ error: t(required) })
      .trim()
      .min(1, { error: t(required) })
      .max(max, { error: t(tooLong) });

  const futureDate = (required: Key, expired: Key) =>
    z
      .string({ error: t(required) })
      .regex(/^\d{4}-\d{2}-\d{2}$/, { error: t(required) })
      .refine((v) => new Date(`${v}T23:59:59`) >= new Date(), { error: t(expired) });

  const mustAccept = (key: Key) => z.literal("on", { error: t(key) });

  return z.object({
    name: text("nameRequired", "nameTooLong"),
    email: z.string().trim().toLowerCase().email({ error: t("emailInvalid") }),
    phone: z
      .string()
      .trim()
      .refine((v) => v.replace(/\D/g, "").length >= 10, { error: t("phoneInvalid") }),
    street: text("streetRequired", "streetTooLong", 200),
    city: text("cityRequired", "cityTooLong"),
    state: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, { error: t("stateInvalid") }),
    zip: z.string().trim().regex(/^\d{5}(-\d{4})?$/, { error: t("zipInvalid") }),
    travel_miles: z.coerce
      .number({ error: t("travelRequired") })
      .refine((n) => (TRAVEL_MILES_CHOICES as readonly number[]).includes(n), { error: t("travelRequired") }),

    vehicle_make: text("makeRequired", "makeTooLong"),
    vehicle_model: text("modelRequired", "modelTooLong"),
    vehicle_year: z.coerce
      .number({ error: t("yearRequired") })
      .int()
      .min(1980, { error: t("yearTooOld") })
      .max(currentYear + 1, { error: t("yearCheck") }),
    vehicle_plate: text("plateRequired", "plateTooLong", 12),

    dl_number: text("dlNumberRequired", "dlNumberTooLong", 30),
    dl_state: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, { error: t("dlStateInvalid") }),
    dl_expires: futureDate("dlExpiresRequired", "dlExpired"),

    insurance_carrier: text("carrierRequired", "carrierTooLong"),
    insurance_policy: text("policyRequired", "policyTooLong", 40),
    insurance_expires: futureDate("insuranceExpiresRequired", "insuranceExpired"),

    washer_brand: text("washerBrandRequired", "washerBrandTooLong"),
    washer_type: z.enum(["top_load", "front_load"], { error: t("washerTypeRequired") }),
    dryer_brand: text("dryerBrandRequired", "dryerBrandTooLong"),
    dryer_type: z.enum(["electric", "gas"], { error: t("dryerTypeRequired") }),

    ref_name: text("refNameRequired", "refNameTooLong"),
    ref_phone: z
      .string()
      .trim()
      .refine((v) => v.replace(/\D/g, "").length >= 10, { error: t("refPhoneInvalid") }),
    ref_relationship: text("refRelationshipRequired", "refRelationshipTooLong"),

    confirm_age: mustAccept("confirmAge"),
    confirm_equipment: mustAccept("confirmEquipment"),
    consent_verify: mustAccept("consentVerify"),
    agree_ic: mustAccept("agreeIc"),
    agree_terms: mustAccept("agreeTerms"),
  });
}

export type ApplicationInput = z.infer<ReturnType<typeof buildApplicationSchema>>;

/**
 * Step 1 of the two-step application (LAUNCH_PLAN.md section 18): only what we need to save the person and
 * reach them. Everything else is asked in step 2 (buildApplicationSchema).
 */
export function buildStartSchema(t: T) {
  const yesNo = (key: Key) => z.enum(["yes", "no"], { error: t(key) });
  return z.object({
    name: z
      .string({ error: t("nameRequired") })
      .trim()
      .min(1, { error: t("nameRequired") })
      .max(120, { error: t("nameTooLong") }),
    email: z.string().trim().toLowerCase().email({ error: t("emailInvalid") }),
    phone: z
      .string()
      .trim()
      .refine((v) => v.replace(/\D/g, "").length >= 10, { error: t("phoneInvalid") }),
    zip: z.string().trim().regex(/^\d{5}(-\d{4})?$/, { error: t("zipInvalid") }),
    has_equipment: yesNo("startEquipmentRequired"),
    has_car: yesNo("startCarRequired"),
    confirm_age: z.literal("on", { error: t("confirmAge") }),
    agree_terms: z.literal("on", { error: t("agreeTerms") }),
  });
}

export type StartInput = z.infer<ReturnType<typeof buildStartSchema>>;

/**
 * Step 2 of the two-step application: only what step 1 did not ask and the photos do not already show.
 * The photos themselves are checked in the action (DOCUMENT_FIELDS).
 */
export function buildFinishSchema(t: T) {
  const text = (required: Key, tooLong: Key, max = 120) =>
    z
      .string({ error: t(required) })
      .trim()
      .min(1, { error: t(required) })
      .max(max, { error: t(tooLong) });
  const mustAccept = (key: Key) => z.literal("on", { error: t(key) });
  return z.object({
    street: text("streetRequired", "streetTooLong", 200),
    city: text("cityRequired", "cityTooLong"),
    state: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, { error: t("stateInvalid") }),
    zip: z.string().trim().regex(/^\d{5}(-\d{4})?$/, { error: t("zipInvalid") }),
    travel_miles: z.coerce
      .number({ error: t("travelRequired") })
      .refine((n) => (TRAVEL_MILES_CHOICES as readonly number[]).includes(n), { error: t("travelRequired") }),
    insurance_expires: z
      .string({ error: t("insuranceExpiresRequired") })
      .regex(/^\d{4}-\d{2}-\d{2}$/, { error: t("insuranceExpiresRequired") })
      .refine((v) => new Date(`${v}T23:59:59`) >= new Date(), { error: t("insuranceExpired") }),
    ref_name: text("refNameRequired", "refNameTooLong"),
    ref_phone: z
      .string()
      .trim()
      .refine((v) => v.replace(/\D/g, "").length >= 10, { error: t("refPhoneInvalid") }),
    ref_relationship: text("refRelationshipRequired", "refRelationshipTooLong"),
    confirm_equipment: mustAccept("confirmEquipment"),
    consent_verify: mustAccept("consentVerify"),
    agree_ic: mustAccept("agreeIc"),
  });
}

/** Which screen of step 2 each field is on (src/app/apply/finish/finish-form.tsx), so an error opens the right one. */
export const FINISH_SCREEN_ONE_FIELDS = ["street", "city", "state", "zip", "travel_miles"] as const;

/** The four required documents. `missing` is the "apply" message shown when one is not attached. */
export const DOCUMENT_FIELDS = [
  { field: "doc_drivers_license", type: "drivers_license", missing: "attachLicense" },
  { field: "doc_vehicle_reg", type: "vehicle_reg", missing: "attachVehicleReg" },
  { field: "doc_insurance_card", type: "insurance_card", missing: "attachInsurance" },
  { field: "doc_equipment_photo", type: "equipment_photo", missing: "attachEquipment" },
] as const satisfies readonly { field: string; type: string; missing: Key }[];

export type ApplyState = {
  message?: string;
  /** Step 1 only: the person answered No to the washer and dryer or the car question, so nothing was saved. */
  notEligible?: boolean;
  fieldErrors?: Record<string, string>;
  values?: Record<string, string | string[]>;
};

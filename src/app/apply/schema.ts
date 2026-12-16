import { z } from "zod";
import { AREA_NAMES } from "@/lib/service-areas";

const currentYear = new Date().getFullYear();

const text = (label: string, max = 120) =>
  z
    .string({ error: `Please enter ${label}.` })
    .trim()
    .min(1, { error: `Please enter ${label}.` })
    .max(max, { error: `${label[0].toUpperCase()}${label.slice(1)} is too long.` });

const futureDate = (label: string) =>
  z
    .string({ error: `Please enter the ${label} expiration date.` })
    .regex(/^\d{4}-\d{2}-\d{2}$/, { error: `Please enter the ${label} expiration date.` })
    .refine((v) => new Date(`${v}T23:59:59`) >= new Date(), { error: `Your ${label} looks expired. Please check the date.` });

const mustAccept = (message: string) => z.literal("on", { error: message });

export const applicationSchema = z.object({
  name: text("your full name"),
  email: z.string().trim().toLowerCase().email({ error: "Please enter a valid email address." }),
  phone: z
    .string()
    .trim()
    .refine((v) => v.replace(/\D/g, "").length >= 10, { error: "Please enter a 10 digit phone number." }),
  street: text("your street address", 200),
  city: text("your city"),
  state: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, { error: "Please use the 2 letter state, like NV." }),
  zip: z.string().trim().regex(/^\d{5}(-\d{4})?$/, { error: "Please enter a 5 digit ZIP code." }),
  areas: z
    .array(z.enum(AREA_NAMES))
    .min(1, { error: "Pick at least one area you can serve." }),

  vehicle_make: text("the vehicle make"),
  vehicle_model: text("the vehicle model"),
  vehicle_year: z.coerce
    .number({ error: "Please enter the vehicle year." })
    .int()
    .min(1980, { error: "Please enter a vehicle year after 1980." })
    .max(currentYear + 1, { error: "Please check the vehicle year." }),
  vehicle_plate: text("the license plate", 12),

  dl_number: text("your driver's license number", 30),
  dl_state: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, { error: "Please use the 2 letter license state, like NV." }),
  dl_expires: futureDate("driver's license"),

  insurance_carrier: text("your insurance company"),
  insurance_policy: text("your policy number", 40),
  insurance_expires: futureDate("insurance"),

  washer_brand: text("your washer brand"),
  washer_type: z.enum(["top_load", "front_load"], { error: "Please choose your washer type." }),
  dryer_brand: text("your dryer brand"),
  dryer_type: z.enum(["electric", "gas"], { error: "Please choose your dryer type." }),

  ref_name: text("your reference's name"),
  ref_phone: z
    .string()
    .trim()
    .refine((v) => v.replace(/\D/g, "").length >= 10, { error: "Please enter your reference's 10 digit phone number." }),
  ref_relationship: text("how you know your reference"),

  payout_method: z.enum(["zelle", "venmo"], { error: "Please choose how you want to be paid." }),
  payout_handle: text("your Zelle email or phone, or Venmo username", 80),

  confirm_age: mustAccept("Please confirm you are at least 18."),
  confirm_equipment: mustAccept("Please confirm you have a working washer and dryer at home."),
  consent_verify: mustAccept("Please allow us to verify your documents."),
  agree_ic: mustAccept("Please accept the Independent Contractor Agreement."),
  agree_terms: mustAccept("Please accept the Terms of Service and Privacy Policy."),
});

export type ApplicationInput = z.infer<typeof applicationSchema>;

export const DOCUMENT_FIELDS = [
  { field: "doc_drivers_license", type: "drivers_license", label: "Driver's license photo" },
  { field: "doc_vehicle_reg", type: "vehicle_reg", label: "Vehicle registration" },
  { field: "doc_insurance_card", type: "insurance_card", label: "Car insurance card" },
  { field: "doc_equipment_photo", type: "equipment_photo", label: "Photo of your washer and dryer" },
] as const;

export type ApplyState = {
  message?: string;
  fieldErrors?: Record<string, string>;
  values?: Record<string, string | string[]>;
};

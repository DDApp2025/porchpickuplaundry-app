"use client";

import Link from "next/link";
import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { useT } from "@/i18n/client";
import { TRAVEL_MILES_CHOICES } from "@/lib/distance";
import { submitApplication } from "./actions";
import type { ApplyState } from "./schema";

export function val(state: ApplyState, name: string, fallback = ""): string {
  const v = state.values?.[name];
  return typeof v === "string" ? v : fallback;
}

export function Err({ state, name }: { state: ApplyState; name: string }) {
  const msg = state.fieldErrors?.[name];
  if (!msg) return null;
  return (
    <p className="mt-1 text-sm text-red-800" id={`${name}-error`} role="alert">
      {msg}
    </p>
  );
}

export function Input({
  state,
  name,
  label,
  type = "text",
  placeholder,
  autoComplete,
  inputMode,
  defaultValue,
  maxLength,
  readOnly,
}: {
  state: ApplyState;
  name: string;
  label: string;
  type?: string;
  placeholder?: string;
  autoComplete?: string;
  inputMode?: "text" | "numeric" | "tel" | "email";
  defaultValue?: string;
  maxLength?: number;
  readOnly?: boolean;
}) {
  const invalid = Boolean(state.fieldErrors?.[name]);
  return (
    <label className="block">
      <span className="field-label">{label}</span>
      <input
        className="field"
        name={name}
        type={type}
        placeholder={placeholder}
        autoComplete={autoComplete}
        inputMode={inputMode}
        maxLength={maxLength}
        readOnly={readOnly}
        defaultValue={val(state, name, defaultValue)}
        aria-invalid={invalid}
        aria-describedby={invalid ? `${name}-error` : undefined}
      />
      <Err state={state} name={name} />
    </label>
  );
}

function Select({ state, name, label, options }: { state: ApplyState; name: string; label: string; options: [string, string][] }) {
  const t = useT("apply");
  return (
    <label className="block">
      <span className="field-label">{label}</span>
      <select className="field" name={name} defaultValue={val(state, name)} aria-invalid={Boolean(state.fieldErrors?.[name])}>
        <option value="">{t("chooseOne")}</option>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
      <Err state={state} name={name} />
    </label>
  );
}

function FileField({ state, name, label, hint }: { state: ApplyState; name: string; label: string; hint: string }) {
  return (
    <label className="block">
      <span className="field-label">{label}</span>
      <input
        className="field file:mr-3 file:rounded-full file:border-0 file:bg-cream-2 file:px-3 file:py-1 file:text-navy"
        name={name}
        type="file"
        accept="image/jpeg,image/png,application/pdf"
        aria-invalid={Boolean(state.fieldErrors?.[name])}
      />
      <span className="mt-1 block text-xs text-muted">{hint}</span>
      <Err state={state} name={name} />
    </label>
  );
}

export function Check({ state, name, children }: { state: ApplyState; name: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="flex items-start gap-3">
        <input type="checkbox" name={name} className="mt-1 h-4 w-4 accent-[var(--gold)]" defaultChecked={val(state, name) === "on"} />
        <span className="text-sm">{children}</span>
      </label>
      <Err state={state} name={name} />
    </div>
  );
}

export function Section({ title, children, note }: { title: string; children: React.ReactNode; note?: string }) {
  return (
    <fieldset className="card space-y-4">
      <legend className="sr-only">{title}</legend>
      <div>
        <h2 className="text-xl text-navy">{title}</h2>
        {note ? <p className="text-sm text-muted mt-1">{note}</p> : null}
      </div>
      {children}
    </fieldset>
  );
}

/**
 * The full application. On /apply?full=1 it is the whole application on one page. On /apply/finish it is step 2
 * of the two-step application (LAUNCH_PLAN.md section 18): `finish` carries the saved step 1 row's id and access,
 * and `initial` shows what step 1 already saved (the email cannot be changed here).
 */
export function ApplyForm({
  runnerPct,
  initial,
  finish,
}: {
  runnerPct: number;
  initial?: Record<string, string>;
  finish?: { rid: string; c: string };
}) {
  const [submitted, action] = useActionState(submitApplication, {} as ApplyState);
  // Before the first submit, show what step 1 saved. After a submit, show exactly what was sent.
  const state: ApplyState = submitted.values || !initial ? submitted : { ...submitted, values: initial };
  // No distance is chosen for the applicant: the radio stays empty until they pick one (kept after an error).
  const chosenMiles = val(state, "travel_miles");
  const t = useT("apply");
  const fileHint = t("fileHint");

  return (
    <form action={action} className="space-y-5" noValidate>
      {finish ? (
        <>
          <input type="hidden" name="rid" value={finish.rid} />
          <input type="hidden" name="c" value={finish.c} />
        </>
      ) : null}
      {state.message ? (
        <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900" role="alert">
          {state.message}
        </div>
      ) : null}

      <Section title={t("sectionAbout")}>
        <Input state={state} name="name" label={t("fullName")} autoComplete="name" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input state={state} name="email" label={t("email")} type="email" autoComplete="email" inputMode="email" readOnly={Boolean(finish)} />
          <Input state={state} name="phone" label={t("mobilePhone")} type="tel" autoComplete="tel" inputMode="tel" placeholder="(702) 555-0100" />
        </div>
        <Input state={state} name="street" label={t("street")} autoComplete="address-line1" />
        <div className="grid gap-4 grid-cols-2 sm:grid-cols-3">
          <div className="col-span-2 sm:col-span-1">
            <Input state={state} name="city" label={t("city")} autoComplete="address-level2" />
          </div>
          <Input state={state} name="state" label={t("state")} defaultValue="NV" maxLength={2} autoComplete="address-level1" />
          <Input state={state} name="zip" label={t("zip")} inputMode="numeric" maxLength={10} autoComplete="postal-code" />
        </div>
      </Section>

      <Section title={t("sectionAreas")} note={t("areasNote")}>
        <div className="grid gap-2 grid-cols-2 sm:grid-cols-4" role="radiogroup" aria-label={t("sectionAreas")} data-testid="travel-miles">
          {TRAVEL_MILES_CHOICES.map((m) => (
            <label key={m} className="flex items-center gap-3 rounded-lg border border-stone bg-cream px-3 py-2">
              <input type="radio" name="travel_miles" value={m} className="h-4 w-4 accent-[var(--gold)]" defaultChecked={chosenMiles === String(m)} />
              <span>{t("milesOption", { n: m })}</span>
            </label>
          ))}
        </div>
        <Err state={state} name="travel_miles" />
      </Section>

      <Section title={t("sectionVehicle")}>
        <div className="grid gap-4 grid-cols-2">
          <Input state={state} name="vehicle_make" label={t("make")} placeholder="Toyota" />
          <Input state={state} name="vehicle_model" label={t("model")} placeholder="Camry" />
          <Input state={state} name="vehicle_year" label={t("year")} inputMode="numeric" maxLength={4} />
          <Input state={state} name="vehicle_plate" label={t("plate")} maxLength={12} />
        </div>
        <FileField state={state} name="doc_vehicle_reg" label={t("vehicleReg")} hint={fileHint} />
      </Section>

      <Section title={t("sectionLicense")}>
        <div className="grid gap-4 grid-cols-2 sm:grid-cols-3">
          <div className="col-span-2 sm:col-span-1">
            <Input state={state} name="dl_number" label={t("licenseNumber")} />
          </div>
          <Input state={state} name="dl_state" label={t("state")} defaultValue="NV" maxLength={2} />
          <Input state={state} name="dl_expires" label={t("expires")} type="date" />
        </div>
        <FileField state={state} name="doc_drivers_license" label={t("licensePhoto")} hint={fileHint} />
      </Section>

      <Section title={t("sectionInsurance")}>
        <div className="grid gap-4 sm:grid-cols-3">
          <Input state={state} name="insurance_carrier" label={t("insuranceCompany")} />
          <Input state={state} name="insurance_policy" label={t("policyNumber")} />
          <Input state={state} name="insurance_expires" label={t("expires")} type="date" />
        </div>
        <FileField state={state} name="doc_insurance_card" label={t("insuranceCard")} hint={fileHint} />
      </Section>

      <Section title={t("sectionEquipment")} note={t("equipmentNote")}>
        <div className="grid gap-4 grid-cols-2">
          <Input state={state} name="washer_brand" label={t("washerBrand")} />
          <Select state={state} name="washer_type" label={t("washerType")} options={[["top_load", t("topLoad")], ["front_load", t("frontLoad")]]} />
          <Input state={state} name="dryer_brand" label={t("dryerBrand")} />
          <Select state={state} name="dryer_type" label={t("dryerType")} options={[["electric", t("electric")], ["gas", t("gas")]]} />
        </div>
        <FileField state={state} name="doc_equipment_photo" label={t("equipmentPhoto")} hint={fileHint} />
      </Section>

      <Section title={t("sectionReference")} note={t("referenceNote")}>
        <div className="grid gap-4 sm:grid-cols-3">
          <Input state={state} name="ref_name" label={t("refName")} />
          <Input state={state} name="ref_phone" label={t("refPhone")} type="tel" inputMode="tel" />
          <Input state={state} name="ref_relationship" label={t("refRelationship")} placeholder={t("refRelationshipPlaceholder")} />
        </div>
      </Section>

      <Section title={t("sectionPay")}>
        <p className="text-sm text-muted">{t("payBody", { pct: runnerPct })}</p>
      </Section>

      <Section title={t("sectionAgreements")}>
        <Check state={state} name="confirm_age">{t("agreeAge")}</Check>
        <Check state={state} name="confirm_equipment">{t("agreeEquipment")}</Check>
        <Check state={state} name="consent_verify">{t("agreeVerify")}</Check>
        <Check state={state} name="agree_ic">
          {t("agreeIcBefore")}{" "}
          <Link href="/concierge-agreement" target="_blank" className="text-navy underline">
            {t("agreeIcLink")}
          </Link>
          {t("agreeIcAfter")}
        </Check>
        <Check state={state} name="agree_terms">
          {t("agreeTermsBefore")}{" "}
          <Link href="/terms" target="_blank" className="text-navy underline">
            {t("termsLink")}
          </Link>{" "}
          {t("agreeTermsAnd")}{" "}
          <Link href="/privacy" target="_blank" className="text-navy underline">
            {t("privacyLink")}
          </Link>
          {t("agreeTermsAfter")}
        </Check>
      </Section>

      <SubmitButton className="btn btn-gold w-full sm:w-auto" pendingLabel={t("submitting")}>
        {t("submit")}
      </SubmitButton>
    </form>
  );
}

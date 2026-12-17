"use client";

import Link from "next/link";
import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { submitApplication } from "./actions";
import type { ApplyState } from "./schema";

type Area = { name: string; zipCount: number };

function val(state: ApplyState, name: string, fallback = ""): string {
  const v = state.values?.[name];
  return typeof v === "string" ? v : fallback;
}

function Err({ state, name }: { state: ApplyState; name: string }) {
  const msg = state.fieldErrors?.[name];
  if (!msg) return null;
  return (
    <p className="mt-1 text-sm text-red-800" id={`${name}-error`} role="alert">
      {msg}
    </p>
  );
}

function Input({
  state,
  name,
  label,
  type = "text",
  placeholder,
  autoComplete,
  inputMode,
  defaultValue,
  maxLength,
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
        defaultValue={val(state, name, defaultValue)}
        aria-invalid={invalid}
        aria-describedby={invalid ? `${name}-error` : undefined}
      />
      <Err state={state} name={name} />
    </label>
  );
}

function Select({ state, name, label, options }: { state: ApplyState; name: string; label: string; options: [string, string][] }) {
  return (
    <label className="block">
      <span className="field-label">{label}</span>
      <select className="field" name={name} defaultValue={val(state, name)} aria-invalid={Boolean(state.fieldErrors?.[name])}>
        <option value="">Choose one</option>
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

function Check({ state, name, children }: { state: ApplyState; name: string; children: React.ReactNode }) {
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

function Section({ title, children, note }: { title: string; children: React.ReactNode; note?: string }) {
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

export function ApplyForm({ areas, runnerPct }: { areas: Area[]; runnerPct: number }) {
  const [state, action] = useActionState(submitApplication, {} as ApplyState);
  const selectedAreas = new Set(Array.isArray(state.values?.areas) ? state.values?.areas : []);
  const fileHint = "JPG, PNG or PDF, up to 10 MB.";

  return (
    <form action={action} className="space-y-5" noValidate>
      {state.message ? (
        <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900" role="alert">
          {state.message}
        </div>
      ) : null}

      <Section title="About you">
        <Input state={state} name="name" label="Full name" autoComplete="name" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input state={state} name="email" label="Email" type="email" autoComplete="email" inputMode="email" />
          <Input state={state} name="phone" label="Mobile phone" type="tel" autoComplete="tel" inputMode="tel" placeholder="(702) 555-0100" />
        </div>
        <Input state={state} name="street" label="Home street address" autoComplete="address-line1" />
        <div className="grid gap-4 grid-cols-2 sm:grid-cols-3">
          <div className="col-span-2 sm:col-span-1">
            <Input state={state} name="city" label="City" autoComplete="address-level2" />
          </div>
          <Input state={state} name="state" label="State" defaultValue="NV" maxLength={2} autoComplete="address-level1" />
          <Input state={state} name="zip" label="ZIP" inputMode="numeric" maxLength={10} autoComplete="postal-code" />
        </div>
      </Section>

      <Section title="Where you can work" note="Pick every area where you are happy to pick up and drop off.">
        <div className="grid gap-2 sm:grid-cols-2">
          {areas.map((a) => (
            <label key={a.name} className="flex items-center gap-3 rounded-lg border border-stone bg-cream px-3 py-2">
              <input type="checkbox" name="areas" value={a.name} className="h-4 w-4 accent-[var(--gold)]" defaultChecked={selectedAreas.has(a.name)} />
              <span>
                {a.name} <span className="text-xs text-muted">({a.zipCount} ZIP codes)</span>
              </span>
            </label>
          ))}
        </div>
        <Err state={state} name="areas" />
      </Section>

      <Section title="Your vehicle">
        <div className="grid gap-4 grid-cols-2">
          <Input state={state} name="vehicle_make" label="Make" placeholder="Toyota" />
          <Input state={state} name="vehicle_model" label="Model" placeholder="Camry" />
          <Input state={state} name="vehicle_year" label="Year" inputMode="numeric" maxLength={4} />
          <Input state={state} name="vehicle_plate" label="License plate" maxLength={12} />
        </div>
        <FileField state={state} name="doc_vehicle_reg" label="Vehicle registration" hint={fileHint} />
      </Section>

      <Section title="Driver's license">
        <div className="grid gap-4 grid-cols-2 sm:grid-cols-3">
          <div className="col-span-2 sm:col-span-1">
            <Input state={state} name="dl_number" label="License number" />
          </div>
          <Input state={state} name="dl_state" label="State" defaultValue="NV" maxLength={2} />
          <Input state={state} name="dl_expires" label="Expires" type="date" />
        </div>
        <FileField state={state} name="doc_drivers_license" label="Photo of your driver's license" hint={fileHint} />
      </Section>

      <Section title="Car insurance">
        <div className="grid gap-4 sm:grid-cols-3">
          <Input state={state} name="insurance_carrier" label="Insurance company" />
          <Input state={state} name="insurance_policy" label="Policy number" />
          <Input state={state} name="insurance_expires" label="Expires" type="date" />
        </div>
        <FileField state={state} name="doc_insurance_card" label="Insurance card" hint={fileHint} />
      </Section>

      <Section title="Washer and dryer" note="Runners wash and fold at home, so we need to see your machines.">
        <div className="grid gap-4 grid-cols-2">
          <Input state={state} name="washer_brand" label="Washer brand" />
          <Select state={state} name="washer_type" label="Washer type" options={[["top_load", "Top load"], ["front_load", "Front load"]]} />
          <Input state={state} name="dryer_brand" label="Dryer brand" />
          <Select state={state} name="dryer_type" label="Dryer type" options={[["electric", "Electric"], ["gas", "Gas"]]} />
        </div>
        <FileField state={state} name="doc_equipment_photo" label="Photo of your washer and dryer" hint={fileHint} />
      </Section>

      <Section title="A reference" note="Someone who is not a relative and can speak to your reliability.">
        <div className="grid gap-4 sm:grid-cols-3">
          <Input state={state} name="ref_name" label="Name" />
          <Input state={state} name="ref_phone" label="Phone" type="tel" inputMode="tel" />
          <Input state={state} name="ref_relationship" label="How you know them" placeholder="Former manager" />
        </div>
      </Section>

      <Section title="Getting paid">
        <p className="text-sm text-muted">
          We pay Runners through Stripe. After you are approved, you set up payouts with Stripe from your Runner profile: Stripe asks for your bank
          account and tax details and handles your tax forms. You keep {runnerPct} percent of each order, sent to your Stripe account once the order is
          delivered and paid.
        </p>
      </Section>

      <Section title="Agreements">
        <Check state={state} name="confirm_age">I am at least 18 years old.</Check>
        <Check state={state} name="confirm_equipment">I have a working washer and dryer at my home that I can use for customer laundry.</Check>
        <Check state={state} name="consent_verify">Porch Pickup Laundry may check the documents and reference I provided.</Check>
        <Check state={state} name="agree_ic">
          I have read and accept the{" "}
          <Link href="/runner-agreement" target="_blank" className="text-navy underline">
            Independent Contractor Agreement
          </Link>
          . I understand I am an independent contractor, not an employee.
        </Check>
        <Check state={state} name="agree_terms">
          I accept the{" "}
          <Link href="/terms" target="_blank" className="text-navy underline">
            Terms of Service
          </Link>{" "}
          and{" "}
          <Link href="/privacy" target="_blank" className="text-navy underline">
            Privacy Policy
          </Link>
          .
        </Check>
      </Section>

      <SubmitButton className="btn btn-gold w-full sm:w-auto" pendingLabel="Sending your application...">
        Submit application
      </SubmitButton>
    </form>
  );
}

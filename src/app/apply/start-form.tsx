"use client";

import Link from "next/link";
import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { useT } from "@/i18n/client";
import { startApplication } from "./actions";
import { Check, Err, Input, val } from "./apply-form";
import type { ApplyState } from "./schema";

function YesNo({ state, name, question }: { state: ApplyState; name: string; question: string }) {
  const t = useT("apply");
  const chosen = val(state, name);
  return (
    <fieldset>
      <legend className="field-label">{question}</legend>
      <div className="mt-1 grid grid-cols-2 gap-2" role="radiogroup" aria-label={question}>
        {(["yes", "no"] as const).map((v) => (
          <label key={v} className="flex items-center gap-3 rounded-lg border border-stone bg-cream px-3 py-3">
            <input type="radio" name={name} value={v} className="h-4 w-4 accent-[var(--gold)]" defaultChecked={chosen === v} />
            <span>{t(v)}</span>
          </label>
        ))}
      </div>
      <Err state={state} name={name} />
    </fieldset>
  );
}

/**
 * Step 1 of the two-step Linen Concierge application (LAUNCH_PLAN.md section 18): about a minute on a phone.
 * It saves the person, emails them their own link to step 2 and sends them there.
 */
export function StartForm() {
  const [state, action] = useActionState(startApplication, {} as ApplyState);
  const t = useT("apply");

  return (
    <form action={action} className="card space-y-4" noValidate data-testid="start-form">
      {state.message ? (
        <div
          className={`rounded-lg border px-4 py-3 text-sm ${state.notEligible ? "border-gold bg-gold-light text-navy" : "border-red-300 bg-red-50 text-red-900"}`}
          role="alert"
          data-testid={state.notEligible ? "start-not-eligible" : "start-error"}
        >
          {state.message}
        </div>
      ) : null}

      <Input state={state} name="name" label={t("fullName")} autoComplete="name" />
      <Input state={state} name="phone" label={t("mobilePhone")} type="tel" autoComplete="tel" inputMode="tel" placeholder="(702) 555-0100" />
      <Input state={state} name="email" label={t("email")} type="email" autoComplete="email" inputMode="email" />
      <Input state={state} name="zip" label={t("homeZip")} inputMode="numeric" maxLength={10} autoComplete="postal-code" />

      <YesNo state={state} name="has_equipment" question={t("startEquipmentQ")} />
      <YesNo state={state} name="has_car" question={t("startCarQ")} />

      <Check state={state} name="confirm_age">{t("agreeAge")}</Check>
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

      <SubmitButton className="btn btn-gold w-full sm:w-auto" pendingLabel={t("startSubmitting")}>
        {t("startSubmit")}
      </SubmitButton>
      <p className="text-sm text-muted">{t("startIntro")}</p>
    </form>
  );
}

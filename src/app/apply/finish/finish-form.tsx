"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { useT } from "@/i18n/client";
import { TRAVEL_MILES_CHOICES } from "@/lib/distance";
import { MAX_FORM_UPLOAD_BYTES, totalUploadBytes } from "@/lib/shrink-image";
import { finishApplication } from "../actions";
import { Check, Err, Input, val } from "../apply-form";
import { PhotoButton } from "./photo-button";
import { FINISH_SCREEN_ONE_FIELDS, type ApplyState } from "../schema";

/**
 * Step 2 of the two-step Linen Concierge application (LAUNCH_PLAN.md section 18), as two short screens in one
 * form: screen 1 is the home address and travel distance, screen 2 is the four photos, the insurance expiration
 * date, a reference and the agreements. Both screens stay in the page (one is hidden), so everything is sent
 * together by the one button on screen 2 and nothing typed is lost when going back.
 */
export function FinishForm({ rid, c, zip }: { rid: string; c: string; zip: string }) {
  const [submitted, action] = useActionState(finishApplication, {} as ApplyState);
  // Before the first submit, show the ZIP that step 1 saved. After a submit, show exactly what was sent.
  const state: ApplyState = submitted.values ? submitted : { ...submitted, values: { zip } };
  const t = useT("apply");
  const [screen, setScreen] = useState<1 | 2>(1);
  const [missing, setMissing] = useState(false);
  const [tooBig, setTooBig] = useState(false);
  // True once the page's scripts are running, so the Next and Back buttons work (the tests wait for it).
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const formRef = useRef<HTMLFormElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const chosenMiles = val(state, "travel_miles");

  // After the server answers with problems, open the screen that has the first one.
  useEffect(() => {
    const errors = submitted.fieldErrors;
    if (!errors) return;
    const onOne = (FINISH_SCREEN_ONE_FIELDS as readonly string[]).some((f) => errors[f]);
    setScreen(onOne ? 1 : 2);
  }, [submitted]);

  const show = (n: 1 | 2) => {
    setScreen(n);
    topRef.current?.scrollIntoView({ block: "start" });
  };

  const next = () => {
    const data = new FormData(formRef.current ?? undefined);
    const filled = ["street", "city", "zip", "travel_miles"].every((f) => String(data.get(f) ?? "").trim() !== "");
    setMissing(!filled);
    if (filled) show(2);
  };

  return (
    <form
      ref={formRef}
      action={action}
      className="space-y-5"
      noValidate
      data-testid="finish-form"
      data-ready={ready ? "1" : undefined}
      onSubmit={(e) => {
        // The host refuses a form post over 4.5 MB in all: say so here instead of failing after a long wait.
        const over = totalUploadBytes(e.currentTarget) > MAX_FORM_UPLOAD_BYTES;
        setTooBig(over);
        if (over) e.preventDefault();
      }}
    >
      <input type="hidden" name="rid" value={rid} />
      <input type="hidden" name="c" value={c} />
      <input type="hidden" name="state" value="NV" />

      <div ref={topRef} className="scroll-mt-4">
        <p className="text-gold uppercase tracking-[0.2em] text-xs font-semibold" data-testid="finish-screen">
          {t(screen === 1 ? "finishScreen1Label" : "finishScreen2Label")}
        </p>
        <div className="mt-2 h-2 rounded-full bg-cream-2" aria-hidden="true">
          <div className={`h-2 rounded-full bg-gold ${screen === 1 ? "w-1/2" : "w-full"}`} />
        </div>
      </div>

      {state.message ? (
        <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900" role="alert">
          {state.message}
        </div>
      ) : null}

      <div hidden={screen !== 1} className="space-y-5" data-testid="finish-screen-1">
        <fieldset className="card space-y-4">
          <legend className="sr-only">{t("finishScreen1Title")}</legend>
          <h2 className="text-xl text-navy">{t("finishScreen1Title")}</h2>
          <Input state={state} name="street" label={t("street")} autoComplete="address-line1" />
          <div className="grid gap-4 grid-cols-2">
            <Input state={state} name="city" label={t("city")} autoComplete="address-level2" />
            <Input state={state} name="zip" label={t("zip")} inputMode="numeric" maxLength={10} autoComplete="postal-code" />
          </div>
        </fieldset>

        <fieldset className="card space-y-4">
          <legend className="sr-only">{t("sectionAreas")}</legend>
          <div>
            <h2 className="text-xl text-navy">{t("sectionAreas")}</h2>
            <p className="text-sm text-muted mt-1">{t("areasNote")}</p>
          </div>
          <div className="grid gap-2 grid-cols-2" role="radiogroup" aria-label={t("sectionAreas")} data-testid="travel-miles">
            {TRAVEL_MILES_CHOICES.map((m) => (
              <label key={m} className="flex items-center gap-3 rounded-lg border border-stone bg-cream px-3 py-3">
                <input type="radio" name="travel_miles" value={m} className="h-4 w-4 accent-[var(--gold)]" defaultChecked={chosenMiles === String(m)} />
                <span>{t("milesOption", { n: m })}</span>
              </label>
            ))}
          </div>
          <Err state={state} name="travel_miles" />
        </fieldset>

        {missing ? (
          <p className="text-sm text-red-800" role="alert" data-testid="finish-missing">
            {t("finishNextMissing")}
          </p>
        ) : null}
        <button type="button" className="btn btn-gold w-full sm:w-auto" onClick={next}>
          {t("finishNext")}
        </button>
      </div>

      <div hidden={screen !== 2} className="space-y-5" data-testid="finish-screen-2">
        <fieldset className="card space-y-4">
          <legend className="sr-only">{t("finishScreen2Title")}</legend>
          <div>
            <h2 className="text-xl text-navy">{t("finishScreen2Title")}</h2>
            <p className="text-sm text-muted mt-1">{t("photoHint")}</p>
          </div>
          <PhotoButton state={state} name="doc_drivers_license" number={1} label={t("photoLicense")} />
          <PhotoButton state={state} name="doc_vehicle_reg" number={2} label={t("photoRegistration")} />
          <PhotoButton state={state} name="doc_insurance_card" number={3} label={t("photoInsurance")} />
          <PhotoButton state={state} name="doc_equipment_photo" number={4} label={t("photoEquipment")} />
          <div>
            <Input state={state} name="insurance_expires" label={t("insuranceExpiresLabel")} type="date" />
            <span className="mt-1 block text-xs text-muted">{t("insuranceExpiresNote")}</span>
          </div>
        </fieldset>

        <fieldset className="card space-y-4">
          <legend className="sr-only">{t("sectionReference")}</legend>
          <div>
            <h2 className="text-xl text-navy">{t("sectionReference")}</h2>
            <p className="text-sm text-muted mt-1">{t("referenceNote")}</p>
          </div>
          <Input state={state} name="ref_name" label={t("refName")} />
          <Input state={state} name="ref_phone" label={t("refPhone")} type="tel" inputMode="tel" />
          <Input state={state} name="ref_relationship" label={t("refRelationship")} placeholder={t("refRelationshipPlaceholder")} />
        </fieldset>

        <fieldset className="card space-y-4">
          <legend className="sr-only">{t("sectionAgreements")}</legend>
          <Check state={state} name="confirm_equipment">{t("agreeEquipment")}</Check>
          <Check state={state} name="consent_verify">{t("agreeVerify")}</Check>
          <Check state={state} name="agree_ic">
            {t("agreeIcBefore")}{" "}
            <Link href="/concierge-agreement" target="_blank" className="text-navy underline">
              {t("agreeIcLink")}
            </Link>
            {t("agreeIcAfter")}
          </Check>
        </fieldset>

        {tooBig ? (
          <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900" role="alert">
            {t("filesTooBig")}
          </div>
        ) : null}
        <div className="flex flex-wrap gap-3">
          <button type="button" className="btn btn-outline" onClick={() => show(1)}>
            {t("finishBack")}
          </button>
          <SubmitButton className="btn btn-gold" pendingLabel={t("submitting")}>
            {t("finishSubmit")}
          </SubmitButton>
        </div>
      </div>
    </form>
  );
}

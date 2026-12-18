"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { useT } from "@/i18n/client";
import { requestMyOrdersLink, type MyOrdersLinkState } from "./actions";

export function MyOrdersRequestForm({ ttlMinutes }: { ttlMinutes: number }) {
  const [state, action] = useActionState(requestMyOrdersLink, {} as MyOrdersLinkState);
  const t = useT("myOrders");
  if (state.sent) {
    return (
      <div className="rounded-lg border border-gold bg-gold-light px-4 py-3 text-sm" role="status" data-testid="my-orders-sent">
        {t("sent", { minutes: ttlMinutes })}
      </div>
    );
  }
  return (
    <form action={action} className="space-y-3" data-testid="my-orders-form">
      {state.error ? (
        <p className="text-sm text-red-800" role="alert" data-testid="my-orders-error">
          {state.error}
        </p>
      ) : null}
      <label className="block">
        <span className="field-label">{t("emailLabel")}</span>
        <input type="email" name="email" required autoComplete="email" inputMode="email" className="field" data-testid="my-orders-email" />
      </label>
      <input type="text" name="_gotcha" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
      <SubmitButton className="btn btn-primary w-full sm:w-auto" pendingLabel={t("sending")}>
        {t("submit")}
      </SubmitButton>
    </form>
  );
}

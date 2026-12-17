"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { useT } from "@/i18n/client";
import { requestOrderLink, type OrderLinkState } from "./actions";

export function RequestLinkForm({ orderId, maskedEmail, ttlMinutes }: { orderId: string; maskedEmail: string | null; ttlMinutes: number }) {
  const [state, action] = useActionState(requestOrderLink, {} as OrderLinkState);
  const t = useT("order");
  if (state.sent) {
    return (
      <div className="rounded-lg border border-gold bg-gold-light px-4 py-3 text-sm" role="status" data-testid="order-link-sent">
        {maskedEmail ? t("linkSentTo", { email: maskedEmail, minutes: ttlMinutes }) : t("linkSent", { minutes: ttlMinutes })}
      </div>
    );
  }
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="order_id" value={orderId} />
      {state.error ? (
        <p className="text-sm text-red-800" role="alert">
          {state.error}
        </p>
      ) : null}
      <SubmitButton className="btn btn-primary w-full sm:w-auto" pendingLabel={t("sending")}>
        {t("emailMeLink")}
      </SubmitButton>
      {maskedEmail ? <p className="text-xs text-muted">{t("willSendTo", { email: maskedEmail })}</p> : null}
    </form>
  );
}

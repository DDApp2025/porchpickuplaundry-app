"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { requestOrderLink, type OrderLinkState } from "./actions";

export function RequestLinkForm({ orderId, maskedEmail, ttlMinutes }: { orderId: string; maskedEmail: string | null; ttlMinutes: number }) {
  const [state, action] = useActionState(requestOrderLink, {} as OrderLinkState);
  if (state.sent) {
    return (
      <div className="rounded-lg border border-gold bg-gold-light px-4 py-3 text-sm" role="status" data-testid="order-link-sent">
        Check your email{maskedEmail ? ` (${maskedEmail})` : ""}. The link works once and expires in {ttlMinutes} minutes.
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
      <SubmitButton className="btn btn-primary w-full sm:w-auto" pendingLabel="Sending...">
        Check status: email me a link
      </SubmitButton>
      {maskedEmail ? <p className="text-xs text-muted">We will send it to {maskedEmail}.</p> : null}
    </form>
  );
}

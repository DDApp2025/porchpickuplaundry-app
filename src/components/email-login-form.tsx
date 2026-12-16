"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import type { RequestLinkState } from "@/lib/auth/request-link";

export function EmailLoginForm({
  action,
  ttlMinutes,
}: {
  action: (prev: RequestLinkState, formData: FormData) => Promise<RequestLinkState>;
  ttlMinutes: number;
}) {
  const [state, formAction] = useActionState(action, {} as RequestLinkState);

  if (state.sent) {
    return (
      <div className="rounded-lg border border-gold bg-gold-light px-4 py-4 text-sm" role="status" data-testid="link-sent">
        <p className="font-medium text-navy mb-1">Check your email.</p>
        <p className="text-muted">
          If that email is registered, a sign-in link is on its way. It works once and expires in {ttlMinutes} minutes.
        </p>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <label className="block">
        <span className="field-label">Email</span>
        <input
          className="field"
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          defaultValue={state.email}
          aria-invalid={Boolean(state.error)}
          required
        />
      </label>
      {state.error ? (
        <p className="text-sm text-red-800" role="alert">
          {state.error}
        </p>
      ) : null}
      <SubmitButton className="btn btn-primary w-full" pendingLabel="Sending...">
        Email me a sign-in link
      </SubmitButton>
    </form>
  );
}

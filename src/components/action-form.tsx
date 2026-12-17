"use client";

import { createContext, useState } from "react";
import type { AdminActionName } from "@/lib/admin-actions";

/** True while an ActionForm's post is on its way; SubmitButton shows its pending label. */
export const ActionFormSubmitting = createContext(false);

/**
 * A plain HTML form that posts to a route handler (for example /admin/act or /concierge/act), which runs the
 * named action and sends the browser back with a normal page load (see src/app/admin/act/route.ts for why).
 * It works before the page has finished loading its scripts, and it cannot leave the page blank.
 */
export function PostForm({
  endpoint,
  action,
  children,
  className,
  testId,
}: {
  endpoint: string;
  action: string;
  children: React.ReactNode;
  className?: string;
  testId?: string;
}) {
  const [submitting, setSubmitting] = useState(false);
  return (
    <form
      method="post"
      action={endpoint}
      className={className}
      data-testid={testId}
      onSubmit={(e) => {
        // Prevent a second post from a double click; the first one is already on its way.
        if (submitting) e.preventDefault();
        else setSubmitting(true);
      }}
    >
      <input type="hidden" name="_action" value={action} />
      <ActionFormSubmitting.Provider value={submitting}>{children}</ActionFormSubmitting.Provider>
    </form>
  );
}

/** An admin action form: posts to /admin/act. */
export function ActionForm({
  action,
  children,
  className,
}: {
  action: AdminActionName;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <PostForm endpoint="/admin/act" action={action} className={className}>
      {children}
    </PostForm>
  );
}

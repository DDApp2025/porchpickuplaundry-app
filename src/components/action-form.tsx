"use client";

import { createContext, useState } from "react";
import type { AdminActionName } from "@/lib/admin-actions";

/** True while an ActionForm's post is on its way; SubmitButton shows its pending label. */
export const ActionFormSubmitting = createContext(false);

/**
 * A plain HTML form for an admin action: it posts to /admin/act, which runs the action and sends the
 * browser back to this page with a normal page load (see src/app/admin/act/route.ts for why).
 * It works before the page has finished loading its scripts, and it cannot leave the page blank.
 */
export function ActionForm({
  action,
  children,
  className,
}: {
  action: AdminActionName;
  children: React.ReactNode;
  className?: string;
}) {
  const [submitting, setSubmitting] = useState(false);
  return (
    <form
      method="post"
      action="/admin/act"
      className={className}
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

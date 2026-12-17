"use client";

import { useContext } from "react";
import { useFormStatus } from "react-dom";
import { ActionFormSubmitting } from "@/components/action-form";
import { useT } from "@/i18n/client";

export function SubmitButton({
  children,
  pendingLabel,
  className = "btn btn-primary",
  name,
  value,
  formAction,
  disabled,
}: {
  children: React.ReactNode;
  pendingLabel?: string;
  className?: string;
  name?: string;
  value?: string;
  formAction?: (formData: FormData) => void | Promise<void>;
  disabled?: boolean;
}) {
  const t = useT("auth");
  const status = useFormStatus();
  const submitting = useContext(ActionFormSubmitting);
  const pending = status.pending || submitting;
  return (
    <button
      type="submit"
      className={className}
      disabled={pending || disabled}
      name={name}
      value={value}
      formAction={formAction}
      aria-busy={pending}
    >
      {pending ? (pendingLabel ?? t("working")) : children}
    </button>
  );
}

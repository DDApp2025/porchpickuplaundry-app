"use server";

import { createElement } from "react";
import { z } from "zod";
import { createLoginLink, LINK_TTL_MINUTES } from "@/lib/auth/links";
import { sendEmail } from "@/lib/email/send";
import { getSettings, isAdminEmail } from "@/lib/settings";
import { createServiceClient } from "@/lib/supabase/service";
import SignInLink from "@/emails/sign-in-link";
import { getLocale } from "@/i18n/server";
import { translator } from "@/i18n/translate";

export type RequestLinkState = { sent?: boolean; error?: string; email?: string };

const emailSchema = z.string().trim().toLowerCase().email();

// The reply is the same whether or not the email is registered, so the form cannot be used to find out
// who is an admin or a Linen Concierge.
const SENT: RequestLinkState = { sent: true };

// Admin emails and the admin sign-in page stay in English.
export async function requestAdminLink(_prev: RequestLinkState, formData: FormData): Promise<RequestLinkState> {
  const parsed = emailSchema.safeParse(formData.get("email"));
  if (!parsed.success) return { error: "Please enter a valid email address.", email: String(formData.get("email") ?? "") };
  const email = parsed.data;

  const settings = await getSettings();
  if (isAdminEmail(settings, email)) {
    const link = await createLoginLink({ email, purpose: "admin", redirectTo: "/admin" });
    await sendEmail({
      to: email,
      subject: "Your Porch Pickup Laundry admin sign-in link",
      template: "sign-in-link",
      react: createElement(SignInLink, { url: link.url, ttlMinutes: LINK_TTL_MINUTES.admin, area: "Admin" }),
    });
  }
  return SENT;
}

export async function requestRunnerLink(_prev: RequestLinkState, formData: FormData): Promise<RequestLinkState> {
  const locale = await getLocale();
  const t = translator(locale, "auth");
  const parsed = emailSchema.safeParse(formData.get("email"));
  if (!parsed.success) return { error: t("invalidEmail"), email: String(formData.get("email") ?? "") };
  const email = parsed.data;

  const supabase = createServiceClient();
  const { data: runner } = await supabase.from("runners").select("id, status").ilike("email", email).maybeSingle();
  // Approved and suspended Linen Concierges can sign in (suspended Linen Concierges see their status but cannot take orders).
  if (runner && (runner.status === "approved" || runner.status === "suspended")) {
    const link = await createLoginLink({ email, purpose: "runner", redirectTo: "/concierge" });
    await sendEmail({
      to: email,
      subject: t("runnerLinkSubject"),
      template: "sign-in-link",
      relatedRunnerId: runner.id,
      react: createElement(SignInLink, { url: link.url, ttlMinutes: LINK_TTL_MINUTES.runner, area: "Concierge", locale }),
    });
  }
  return SENT;
}

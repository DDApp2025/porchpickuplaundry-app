import "server-only";
import { render } from "@react-email/components";
import { Resend } from "resend";
import type { ReactElement } from "react";
import { CONTACT_EMAIL } from "@/lib/contact";
import { env } from "@/lib/env";
import { createServiceClient } from "@/lib/supabase/service";

export type SendEmailInput = {
  to: string;
  subject: string;
  /** Template name, recorded in email_log (for example "application-received"). */
  template: string;
  react: ReactElement;
  relatedOrderId?: string | null;
  relatedRunnerId?: string | null;
};

export type SendEmailResult = { status: "sent" | "logged" | "failed"; id?: string; error?: string };

const MAX_ATTEMPTS = 3;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Sends a transactional email through Resend, retrying up to 3 times with backoff, and writes an
 * audit row to email_log for every attempt outcome. Every email has reply-to set to the public contact
 * address (CONTACT_EMAIL), so replies reach a real inbox instead of the no-reply sender. Without RESEND_API_KEY the email is not sent:
 * it is printed to the server console and stored (with its plain-text body) in email_log.
 * Never throws: email problems must not break the action that triggered them.
 */
export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  let html = "";
  let text = "";
  try {
    html = await render(input.react);
    text = await render(input.react, { plainText: true });
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    await writeLog(input, "failed", { error, attempts: 0 });
    return { status: "failed", error };
  }

  const apiKey = env.resendApiKey;
  if (!apiKey) {
    console.log(
      `\n[email:logged] to=${input.to} reply-to=${CONTACT_EMAIL} template=${input.template}\nsubject: ${input.subject}\n${text}\n[email:end]\n`,
    );
    await writeLog(input, "logged", { bodyText: text, attempts: 0 });
    return { status: "logged" };
  }

  const resend = new Resend(apiKey);
  let lastError = "";
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const { data, error } = await resend.emails.send({
        from: `Porch Pickup Laundry <${env.resendFromEmail}>`,
        replyTo: CONTACT_EMAIL,
        to: input.to,
        subject: input.subject,
        html,
        text,
      });
      if (error) throw new Error(error.message);
      await writeLog(input, "sent", { providerId: data?.id, attempts: attempt });
      return { status: "sent", id: data?.id };
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
      if (attempt < MAX_ATTEMPTS) await sleep(500 * 2 ** (attempt - 1));
    }
  }

  console.error(`[email:failed] to=${input.to} template=${input.template}: ${lastError}`);
  await writeLog(input, "failed", { error: lastError, attempts: MAX_ATTEMPTS });
  return { status: "failed", error: lastError };
}

async function writeLog(
  input: SendEmailInput,
  status: "sent" | "logged" | "failed",
  extra: { providerId?: string; error?: string; attempts: number; bodyText?: string },
) {
  try {
    const supabase = createServiceClient();
    await supabase.from("email_log").insert({
      to_email: input.to,
      template: input.template,
      subject: input.subject,
      status,
      provider_id: extra.providerId ?? null,
      error: extra.error ?? null,
      attempts: Math.max(1, extra.attempts),
      body_text: extra.bodyText ?? null,
      related_order_id: input.relatedOrderId ?? null,
      related_runner_id: input.relatedRunnerId ?? null,
    });
  } catch (e) {
    console.error("[email:log-failed]", e);
  }
}

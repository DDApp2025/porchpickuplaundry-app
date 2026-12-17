import type { RunnerRow } from "@/lib/auth/session";
import { CONTACT_EMAIL } from "@/lib/contact";

const MESSAGES: Record<string, { title: string; body: string }> = {
  pending: {
    title: "Your application is under review",
    body: "We review every application by hand and usually reply within 2 business days. You will get an email when you are approved.",
  },
  needs_info: {
    title: "We need a little more information",
    body: "Check your email for our request and reply with what we asked for. We will pick your application back up as soon as we hear from you.",
  },
  suspended: {
    title: "Your Runner account is paused",
    body: `You cannot accept new orders right now. Reply to any of our emails or email us at ${CONTACT_EMAIL} if you have questions.`,
  },
  rejected: {
    title: "Your application was not approved",
    body: "You cannot accept orders. If your situation has changed, reply to our last email.",
  },
};

/** Shown instead of order screens to Runners who are not approved. */
export function RunnerStatusNotice({ runner }: { runner: RunnerRow }) {
  const m = MESSAGES[runner.status] ?? MESSAGES.pending;
  return (
    <div className="card max-w-xl" data-testid="runner-status-notice">
      <h1 className="text-2xl text-navy mb-2">{m.title}</h1>
      <p className="text-muted">{m.body}</p>
    </div>
  );
}

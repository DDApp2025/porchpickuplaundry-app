import type { RunnerRow } from "@/lib/auth/session";
import { getT } from "@/i18n/server";
import { CONTACT_EMAIL } from "@/lib/contact";

const KEYS = {
  pending: { title: "pendingTitle", body: "pendingBody" },
  needs_info: { title: "needsInfoTitle", body: "needsInfoBody" },
  suspended: { title: "suspendedTitle", body: "suspendedBody" },
  rejected: { title: "rejectedTitle", body: "rejectedBody" },
} as const;

/** Shown instead of order screens to Linen Concierges who are not approved. */
export async function RunnerStatusNotice({ runner }: { runner: RunnerRow }) {
  const t = await getT("runner");
  const k = KEYS[runner.status as keyof typeof KEYS] ?? KEYS.pending;
  const m = { title: t(k.title), body: t(k.body, { email: CONTACT_EMAIL }) };
  return (
    <div className="card max-w-xl" data-testid="runner-status-notice">
      <h1 className="text-2xl text-navy mb-2">{m.title}</h1>
      <p className="text-muted">{m.body}</p>
    </div>
  );
}

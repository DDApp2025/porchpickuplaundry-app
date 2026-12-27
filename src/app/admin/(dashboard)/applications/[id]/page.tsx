import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusBadge } from "@/components/status-badge";
import { StripeStatus } from "@/components/stripe-status";
import { SubmitButton } from "@/components/submit-button";
import { formatDate, formatDateTime, formatPhone } from "@/lib/format";
import { firstName, signedDocumentUrl } from "@/lib/runners";
import { homeZipOf } from "@/lib/distance";
import { areaForZip } from "@/lib/service-areas";
import { createServiceClient } from "@/lib/supabase/service";
import { ActionForm } from "@/components/action-form";
import { applicationToken } from "@/lib/application-access";
import { finishRemindersSent, isApplicationStarted } from "@/lib/application-steps";
import { env } from "@/lib/env";

export const metadata = { title: "Application" };

const DOC_LABELS: Record<string, string> = {
  drivers_license: "Driver's license",
  vehicle_reg: "Vehicle registration",
  insurance_card: "Insurance card",
  equipment_photo: "Washer and dryer",
};

type Json = Record<string, unknown>;
const j = (v: unknown): Json => (v && typeof v === "object" ? (v as Json) : {});
const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-1.5 border-b border-cream-2 last:border-0 text-sm">
      <span className="text-muted">{label}</span>
      <span className="text-right font-medium">{value || <span className="text-muted">Not given</span>}</span>
    </div>
  );
}

export default async function ApplicationDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = createServiceClient();

  const { data: r } = await supabase.from("runners").select("*").eq("id", id).maybeSingle();
  if (!r) notFound();

  const [{ data: docs }, { data: events }] = await Promise.all([
    supabase.from("runner_documents").select("*").eq("runner_id", id).order("uploaded_at"),
    supabase.from("runner_events").select("*").eq("runner_id", id).order("created_at", { ascending: false }),
  ]);
  const docsWithUrls = await Promise.all((docs ?? []).map(async (d) => ({ ...d, url: await signedDocumentUrl(d.storage_path) })));

  const addr = j(r.home_address);
  const vehicle = j(r.vehicle);
  const dl = j(r.drivers_license);
  const ins = j(r.insurance);
  const washer = j(r.washer);
  const dryer = j(r.dryer);
  const ref = j(r.reference);
  const homeZip = homeZipOf(r.home_address);
  const started = isApplicationStarted(r.agreements);

  const decision = r.status !== "approved" ? (
        <div className="space-y-4" data-testid="decision">
          <h2 className="text-2xl text-navy">What do you want to do?</h2>

          {r.status === "rejected" ? (
            <div className="rounded-2xl border-2 border-navy bg-white p-5 space-y-3" data-testid="undo-box">
              <p className="text-lg font-semibold text-navy">This person was turned down.</p>
              <p className="text-sm text-muted">
                Was that a mistake? Press the button to open the application again.
                {started ? " They will be emailed their link to finish." : " Nobody is emailed."}
              </p>
              <ActionForm action="application-reopen">
                <input type="hidden" name="runner_id" value={r.id} />
                <SubmitButton className="btn btn-outline btn-lg w-full sm:w-auto" pendingLabel="Opening...">
                  Undo. Open it again
                </SubmitButton>
              </ActionForm>
            </div>
          ) : null}

          {started ? (
            <div className="rounded-2xl border-2 border-green-700 bg-green-50 p-5 space-y-3" data-testid="contact-box">
              <p className="text-lg font-semibold text-navy">Help {firstName(r.name)} finish</p>
              <p className="text-sm">They still need to send 4 pictures. There is nothing to approve yet.</p>
              <div className="grid gap-3 sm:grid-cols-3">
                <a href={`tel:${r.phone}`} className="btn btn-gold btn-lg w-full">
                  Call
                </a>
                <a href={`sms:${r.phone}`} className="btn btn-gold btn-lg w-full">
                  Text
                </a>
                {r.status === "needs_info" ? (
                  <ActionForm action="application-send-link">
                    <input type="hidden" name="runner_id" value={r.id} />
                    <SubmitButton className="btn btn-gold btn-lg w-full" pendingLabel="Sending...">
                      Email their link again
                    </SubmitButton>
                  </ActionForm>
                ) : null}
              </div>
              <p className="text-sm text-muted">Phone: {formatPhone(r.phone)}</p>
            </div>
          ) : (
            <>
              <div className="rounded-2xl border-2 border-green-700 bg-green-50 p-5 space-y-3" data-testid="approve-box">
                <p className="text-lg font-semibold text-navy">Yes. Approve this person</p>
                <p className="text-sm">They get an email with a link to sign in and start.</p>
                <ActionForm action="application-approve">
                  <input type="hidden" name="runner_id" value={r.id} />
                  <SubmitButton className="btn btn-gold btn-lg w-full sm:w-auto" pendingLabel="Approving...">
                    Approve and email sign-in link
                  </SubmitButton>
                </ActionForm>
              </div>

              <div className="rounded-2xl border-2 border-gold bg-gold-light p-5" data-testid="ask-box">
                <ActionForm action="application-request-info" className="space-y-3">
                  <input type="hidden" name="runner_id" value={r.id} />
                  <label className="block">
                    <span className="block text-lg font-semibold text-navy">Not yet. Ask them for something</span>
                    <span className="block text-sm mb-2">Type what you need. They get it by email. This does not turn them down.</span>
                    <textarea name="note" rows={2} className="field" placeholder="For example: your insurance card photo is blurry, please send a clearer one." />
                  </label>
                  <SubmitButton className="btn btn-outline btn-lg w-full sm:w-auto" pendingLabel="Sending...">
                    Send my question
                  </SubmitButton>
                </ActionForm>
              </div>
            </>
          )}

          {r.status !== "rejected" ? (
            <details className="rounded-2xl border border-stone bg-white p-4" data-testid="reject-box">
              <summary className="cursor-pointer text-sm text-muted">No. Turn this person down (tap to open)</summary>
              <ActionForm action="application-reject" className="space-y-3 mt-4">
                <input type="hidden" name="runner_id" value={r.id} />
                <p className="text-sm text-red-900 font-medium">This emails the person to say they were not accepted.</p>
                <label className="block">
                  <span className="field-label">Why (optional, they will see this)</span>
                  <textarea name="reason" rows={2} className="field" />
                </label>
                <label className="flex items-center gap-3 text-sm font-medium">
                  <input type="checkbox" name="sure" required className="h-5 w-5" />
                  <span>Yes, I am sure</span>
                </label>
                <SubmitButton className="btn btn-danger" pendingLabel="Sending...">
                  Turn down and email them
                </SubmitButton>
              </ActionForm>
            </details>
          ) : null}
        </div>
      ) : (
        <div className="card text-sm text-muted">
          Approved {formatDateTime(r.approved_at)}. Manage this Linen Concierge on the{" "}
          <Link href="/admin/concierges" className="text-navy underline">
            Linen Concierges
          </Link>{" "}
          page.
          {r.stripe_ready ? null : " They can accept orders after they finish Stripe payout setup from their Linen Concierge profile."}
          {r.stripe_account_id ? (
            <ActionForm action="runner-stripe-refresh" className="mt-3">
              <input type="hidden" name="runner_id" value={r.id} />
              <SubmitButton className="btn btn-outline" pendingLabel="Checking...">
                Refresh from Stripe
              </SubmitButton>
            </ActionForm>
          ) : null}
        </div>
      );

  return (
    <div className="space-y-5">
      <Link href="/admin/applications" className="text-sm text-navy hover:underline">
        Back to applications
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-3xl text-navy">{r.name}</h1>
        <StatusBadge status={r.status} />
      </div>

      {started ? (
        <div className="rounded-lg border border-gold bg-gold-light px-4 py-3 text-sm text-navy" data-testid="started-notice">
          <p className="text-lg font-semibold">Started, not finished. This is not a full application yet.</p>
          <p className="mt-1">
            {firstName(r.name)} only gave a name, phone, email and ZIP. No pictures and no address have been sent yet, so the rest of this page is
            empty on purpose. Call or text them with the buttons below. Reminder emails sent so far: {finishRemindersSent(r.agreements)} of 2. Their own
            link to finish:
          </p>
          <p className="mt-1 break-all font-mono text-xs">{`${env.appUrl}/apply/finish?r=${r.id}&c=${applicationToken(r.id)}&lang=${r.language === "es" ? "es" : "en"}`}</p>
        </div>
      ) : null}
      {started ? decision : null}

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="card">
          <h2 className="text-lg text-navy mb-2">Contact and travel distance</h2>
          <Row label="Email" value={r.email} />
          <Row label="Phone" value={formatPhone(r.phone)} />
          {started ? null : <Row label="Home" value={`${s(addr.street)}, ${s(addr.city)}, ${s(addr.state)} ${s(addr.zip)}`} />}
          <Row label="Home area" value={homeZip ? `${areaForZip(homeZip)} (${homeZip})` : "Home ZIP unknown"} />
          {started ? null : <Row label="Travels up to" value={`${r.travel_miles} miles from home`} />}
          <Row label={started ? "Started" : "Applied"} value={formatDateTime(r.created_at)} />
          <Row label="Source" value={r.channel} />
          {started ? null : <Row label="Stripe payouts" value={<StripeStatus runner={r} />} />}
        </div>
        <div className="card" hidden={started}>
          <h2 className="text-lg text-navy mb-2">Vehicle, license, insurance</h2>
          {!s(vehicle.plate) && !s(dl.number) ? (
            <p className="text-xs text-muted mb-2">Two-step applications do not type these in: read them from the photos under Documents.</p>
          ) : null}
          <Row label="Vehicle" value={`${s(vehicle.year)} ${s(vehicle.make)} ${s(vehicle.model)}`} />
          <Row label="Plate" value={s(vehicle.plate)} />
          <Row label="License" value={`${s(dl.number)} (${s(dl.state)})`} />
          <Row label="License expires" value={formatDate(s(dl.expires_on))} />
          <Row label="Insurance" value={`${s(ins.carrier)}, policy ${s(ins.policy_number)}`} />
          <Row label="Insurance expires" value={formatDate(s(ins.expires_on))} />
        </div>
        <div className="card" hidden={started}>
          <h2 className="text-lg text-navy mb-2">Equipment and reference</h2>
          <Row label="Washer" value={`${s(washer.brand)} (${s(washer.type).replace("_", " ")})`} />
          <Row label="Dryer" value={`${s(dryer.brand)} (${s(dryer.type)})`} />
          <Row label="Reference" value={`${s(ref.name)}, ${formatPhone(s(ref.phone))}`} />
          <Row label="Relationship" value={s(ref.relationship)} />
        </div>
        <div className="card">
          <h2 className="text-lg text-navy mb-2">History</h2>
          {events?.length ? (
            <ul className="text-sm space-y-2">
              {events.map((e) => (
                <li key={e.id}>
                  <span className="text-muted">{formatDateTime(e.created_at)}</span> {e.event_type.replace(/_/g, " ")}
                  {e.note ? <span className="block text-muted">{e.note}</span> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">No history yet.</p>
          )}
        </div>
      </div>

      <div className="card" hidden={started}>
        <h2 className="text-lg text-navy mb-3">Documents</h2>
        {!docsWithUrls.length ? <p className="text-sm text-muted">No documents uploaded.</p> : null}
        <div className="grid gap-4 md:grid-cols-2" data-testid="documents">
          {docsWithUrls.map((d) => (
            <figure key={d.id} className="rounded-lg border border-stone overflow-hidden bg-cream">
              <figcaption className="flex items-center justify-between px-3 py-2 text-sm bg-cream-2">
                <span className="font-medium">{DOC_LABELS[d.type] ?? d.type}</span>
                {d.url ? (
                  <a href={d.url} target="_blank" rel="noreferrer" className="text-navy underline">
                    Open
                  </a>
                ) : null}
              </figcaption>
              {!d.url ? (
                <p className="p-3 text-sm text-red-800">File could not be loaded.</p>
              ) : d.mime_type === "application/pdf" ? (
                <iframe src={d.url} title={DOC_LABELS[d.type] ?? d.type} className="w-full h-80 bg-white" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={d.url} alt={DOC_LABELS[d.type] ?? d.type} className="w-full max-h-80 object-contain bg-white" />
              )}
            </figure>
          ))}
        </div>
        <p className="text-xs text-muted mt-3">Document links expire after 10 minutes. Reload the page for fresh links.</p>
      </div>

      {started ? null : decision}
    </div>
  );
}

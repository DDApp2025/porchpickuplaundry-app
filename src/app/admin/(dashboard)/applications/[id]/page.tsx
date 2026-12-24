import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusBadge } from "@/components/status-badge";
import { StripeStatus } from "@/components/stripe-status";
import { SubmitButton } from "@/components/submit-button";
import { formatDate, formatDateTime, formatPhone } from "@/lib/format";
import { signedDocumentUrl } from "@/lib/runners";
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
  const decided = r.status === "approved" || r.status === "rejected";

  return (
    <div className="space-y-5">
      <Link href="/admin/applications" className="text-sm text-navy hover:underline">
        Back to applications
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-3xl text-navy">{r.name}</h1>
        <StatusBadge status={r.status} />
      </div>

      {isApplicationStarted(r.agreements) ? (
        <div className="rounded-lg border border-gold bg-gold-light px-4 py-3 text-sm text-navy" data-testid="started-notice">
          <p className="font-medium">Started, not finished (step 1 of 2).</p>
          <p className="mt-1">
            This person gave their name, phone, email and home ZIP. They have not added their address, vehicle, license, insurance, washer and dryer or
            documents yet, so there is nothing to approve. Reminder emails sent: {finishRemindersSent(r.agreements)} of 2. You can call or text them, or
            send them their own link to finish:
          </p>
          <p className="mt-1 break-all font-mono text-xs">{`${env.appUrl}/apply/finish?r=${r.id}&c=${applicationToken(r.id)}&lang=${r.language === "es" ? "es" : "en"}`}</p>
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="card">
          <h2 className="text-lg text-navy mb-2">Contact and travel distance</h2>
          <Row label="Email" value={r.email} />
          <Row label="Phone" value={formatPhone(r.phone)} />
          <Row label="Home" value={`${s(addr.street)}, ${s(addr.city)}, ${s(addr.state)} ${s(addr.zip)}`} />
          <Row label="Home area" value={homeZip ? `${areaForZip(homeZip)} (${homeZip})` : "Home ZIP unknown"} />
          <Row label="Travels up to" value={`${r.travel_miles} miles from home`} />
          <Row label="Applied" value={formatDateTime(r.created_at)} />
          <Row label="Source" value={r.channel} />
          <Row label="Stripe payouts" value={<StripeStatus runner={r} />} />
        </div>
        <div className="card">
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
        <div className="card">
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

      <div className="card">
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

      {!decided || r.status !== "approved" ? (
        <div className="card space-y-5">
          <h2 className="text-lg text-navy">Decision</h2>
          <ActionForm action="application-approve">
            <input type="hidden" name="runner_id" value={r.id} />
            <SubmitButton className="btn btn-gold" pendingLabel="Approving...">
              Approve and email sign-in link
            </SubmitButton>
          </ActionForm>
          <ActionForm action="application-request-info" className="space-y-2">
            <input type="hidden" name="runner_id" value={r.id} />
            <label className="block">
              <span className="field-label">Request more information</span>
              <textarea name="note" rows={2} className="field" placeholder="For example: your insurance card photo is blurry, please send a clearer one." />
            </label>
            <SubmitButton className="btn btn-outline" pendingLabel="Sending...">
              Send request
            </SubmitButton>
          </ActionForm>
          {r.status !== "rejected" ? (
            <ActionForm action="application-reject" className="space-y-2">
              <input type="hidden" name="runner_id" value={r.id} />
              <label className="block">
                <span className="field-label">Reject (reason is included in the email, optional)</span>
                <textarea name="reason" rows={2} className="field" />
              </label>
              <SubmitButton className="btn btn-danger" pendingLabel="Rejecting...">
                Reject application
              </SubmitButton>
            </ActionForm>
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
      )}
    </div>
  );
}

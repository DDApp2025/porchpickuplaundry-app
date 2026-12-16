import { SubmitButton } from "@/components/submit-button";
import { requireRunner } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { AREA_NAMES, areaForZip, groupZipsByArea } from "@/lib/service-areas";
import { getSettings } from "@/lib/settings";
import { createServiceClient } from "@/lib/supabase/service";
import { updateDetailsAction, updateInsuranceAction, uploadW9Action } from "./actions";

export const metadata = { title: "Profile" };

const fileClass = "field file:mr-3 file:rounded-full file:border-0 file:bg-cream-2 file:px-3 file:py-1 file:text-navy";

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ notice?: string; error?: string }> }) {
  const { runner } = await requireRunner();
  const { notice, error } = await searchParams;
  const settings = await getSettings();
  const groups = groupZipsByArea(settings.service_area_zips);
  const areas = AREA_NAMES.filter((a) => groups[a].length > 0);
  const myAreas = new Set(runner.service_zips.map(areaForZip));

  const service = createServiceClient();
  const { data: docs } = await service
    .from("runner_documents")
    .select("type, uploaded_at")
    .eq("runner_id", runner.id)
    .in("type", ["insurance_card", "w9"])
    .order("uploaded_at", { ascending: false });
  const w9 = docs?.find((d) => d.type === "w9");
  const ins = (runner.insurance ?? {}) as { carrier?: string; policy_number?: string; expires_on?: string };
  const insExpired = ins.expires_on ? new Date(`${ins.expires_on}T23:59:59`) < new Date() : false;

  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <h1 className="text-3xl text-navy mb-1">Profile</h1>
        <p className="text-muted">
          {runner.name} · {runner.email}
        </p>
      </div>
      {notice ? (
        <div className="rounded-lg border border-green-300 bg-green-50 px-4 py-3 text-sm text-green-900" role="status">
          {notice}
        </div>
      ) : null}
      {error ? (
        <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900" role="alert">
          {error}
        </div>
      ) : null}

      <form action={updateDetailsAction} className="card space-y-4">
        <h2 className="text-xl text-navy">Contact, areas and pay</h2>
        <label className="block">
          <span className="field-label">Mobile phone</span>
          <input className="field" name="phone" type="tel" inputMode="tel" defaultValue={runner.phone} required />
        </label>
        <fieldset>
          <legend className="field-label">Areas you serve</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {areas.map((a) => (
              <label key={a} className="flex items-center gap-3 rounded-lg border border-stone bg-cream px-3 py-2">
                <input type="checkbox" name="areas" value={a} defaultChecked={myAreas.has(a)} className="h-4 w-4 accent-[var(--gold)]" />
                <span>{a}</span>
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-muted">You currently cover {runner.service_zips.length} ZIP codes.</p>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="field-label">Payout method</span>
            <select className="field" name="payout_method" defaultValue={runner.payout_method ?? ""}>
              <option value="">Choose one</option>
              <option value="zelle">Zelle</option>
              <option value="venmo">Venmo</option>
            </select>
          </label>
          <label className="block">
            <span className="field-label">Zelle email or phone, or Venmo username</span>
            <input className="field" name="payout_handle" defaultValue={runner.payout_handle ?? ""} />
          </label>
        </div>
        <SubmitButton className="btn btn-primary" pendingLabel="Saving...">
          Save changes
        </SubmitButton>
      </form>

      <form action={updateInsuranceAction} className="card space-y-4">
        <div>
          <h2 className="text-xl text-navy">Car insurance</h2>
          <p className={`text-sm ${insExpired ? "text-red-800 font-medium" : "text-muted"}`}>
            {ins.carrier ? `${ins.carrier}, policy ${ins.policy_number ?? ""}, ` : ""}
            {ins.expires_on ? `${insExpired ? "expired" : "expires"} ${formatDate(ins.expires_on)}` : "No expiration on file"}
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="block">
            <span className="field-label">Insurance company</span>
            <input className="field" name="insurance_carrier" defaultValue={ins.carrier ?? ""} />
          </label>
          <label className="block">
            <span className="field-label">Policy number</span>
            <input className="field" name="insurance_policy" defaultValue={ins.policy_number ?? ""} />
          </label>
          <label className="block">
            <span className="field-label">Expires</span>
            <input className="field" name="insurance_expires" type="date" />
          </label>
        </div>
        <label className="block">
          <span className="field-label">New insurance card</span>
          <input className={fileClass} name="insurance_card" type="file" accept="image/jpeg,image/png,application/pdf" />
          <span className="mt-1 block text-xs text-muted">JPG, PNG or PDF, up to 10 MB.</span>
        </label>
        <SubmitButton className="btn btn-primary" pendingLabel="Uploading...">
          Update insurance
        </SubmitButton>
      </form>

      <form action={uploadW9Action} className="card space-y-4">
        <div>
          <h2 className="text-xl text-navy">W-9 tax form</h2>
          <p className="text-sm text-muted">
            {w9 ? `On file, uploaded ${formatDate(w9.uploaded_at)}.` : "We need a W-9 before your first payout."}
          </p>
        </div>
        <label className="block">
          <span className="field-label">W-9 (signed)</span>
          <input className={fileClass} name="w9" type="file" accept="image/jpeg,image/png,application/pdf" />
          <span className="mt-1 block text-xs text-muted">PDF preferred. JPG or PNG photos also work. Up to 10 MB.</span>
        </label>
        <SubmitButton className="btn btn-primary" pendingLabel="Uploading...">
          Upload W-9
        </SubmitButton>
      </form>
    </div>
  );
}

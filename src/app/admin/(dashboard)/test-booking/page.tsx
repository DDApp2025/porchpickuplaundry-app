import { requireAdmin } from "@/lib/auth/session";
import { todayInVegas } from "@/lib/bookings";
import { addDays } from "@/lib/payouts";

export const dynamic = "force-dynamic";
export const metadata = { title: "Test booking" };

/**
 * Robert, rule 8: one real paid booking while the public form shows the waitlist. It goes through the normal booking
 * path (Stripe Checkout, real card, all the emails), marked as a test in its details. Admins only.
 */
export default async function TestBookingPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { email } = await requireAdmin();
  const q = await searchParams;
  const tomorrow = addDays(todayInVegas(), 1);
  return (
    <div className="mx-auto max-w-xl space-y-4" data-testid="test-booking-page">
      <h1 className="text-3xl text-navy">Make a real paid test booking</h1>
      <div className="card space-y-2 text-sm text-muted">
        <p>
          This books exactly like a customer would, even while the public booking form shows the waitlist: the next page is the real Stripe
          payment page, and the card you enter is charged the 2 bag minimum. All the customer emails go to the email you type below.
        </p>
        <p>
          The order is marked as a test booking. If no Linen Concierge accepts it, it is canceled and refunded in full automatically 2 hours
          before the pickup window. You can also cancel it yourself on its admin order page for a full refund before anyone accepts it.
        </p>
      </div>
      {q.error ? (
        <p className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900" role="alert" data-testid="test-booking-error">
          {q.error}
        </p>
      ) : null}
      <form method="post" action="/admin/test-booking/start" className="card space-y-3">
        <label className="block">
          <span className="field-label">Name</span>
          <input className="field" name="name" required defaultValue="Robert Test" />
        </label>
        <label className="block">
          <span className="field-label">Email (gets the customer emails)</span>
          <input className="field" type="email" name="email" required defaultValue={email} />
        </label>
        <label className="block">
          <span className="field-label">Phone</span>
          <input className="field" name="phone" required defaultValue="7025550102" />
        </label>
        <label className="block">
          <span className="field-label">Street address</span>
          <input className="field" name="street" required />
        </label>
        <div className="grid grid-cols-3 gap-3">
          <label className="block col-span-1">
            <span className="field-label">City</span>
            <input className="field" name="city" required defaultValue="Las Vegas" />
          </label>
          <label className="block">
            <span className="field-label">State</span>
            <input className="field" name="state" required defaultValue="NV" maxLength={2} />
          </label>
          <label className="block">
            <span className="field-label">ZIP</span>
            <input className="field" name="zip" required inputMode="numeric" defaultValue="89148" />
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="field-label">Pickup date</span>
            <input className="field" type="date" name="pickup_date" required defaultValue={tomorrow} min={todayInVegas()} />
          </label>
          <label className="block">
            <span className="field-label">Window</span>
            <select className="field" name="window" defaultValue="am">
              <option value="am">AM (8am to 12pm)</option>
              <option value="pm">PM (12pm to 8pm)</option>
            </select>
          </label>
        </div>
        <label className="block">
          <span className="field-label">Bags</span>
          <select className="field" name="bags" defaultValue="2 bags">
            <option value="1 bag">1 bag</option>
            <option value="2 bags">2 bags</option>
            <option value="3 bags">3 bags</option>
            <option value="4 bags">4 bags</option>
          </select>
          <span className="mt-1 block text-xs text-muted">One bag is a standard 13-gallon kitchen bag, tied closed.</span>
        </label>
        <label className="block">
          <span className="field-label">Notes (optional)</span>
          <input className="field" name="details" />
        </label>
        <button type="submit" className="btn btn-gold" data-testid="test-booking-submit">
          Continue to the Stripe payment page
        </button>
      </form>
    </div>
  );
}

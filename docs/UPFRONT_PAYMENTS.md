# Upfront card payments: design (Robert, 2026-12-17)

This is the one design for Robert's 11 changes of 2026-12-17. All work on the app, the marketing site,
the legal drafts and the docs follows it. Do not use em-dashes anywhere. Everything that customers or
Linen Concierges see is in English and Spanish. Admin pages stay English only.

**Prices superseded (2026-12-17, 5:17 PM).** The amounts below are the ones this design was built with ($34.99 per
bag, Rush +25 percent, 86/14 split). Robert's new pricing replaced them: $17.99 per bag (2-bag minimum $35.98),
Rush is double the regular price (`rush_pct` 100, so the Rush minimum is $71.96), the Linen Concierge gets 90 percent
and the platform 10. Every rule in this design is unchanged; only the numbers moved. Orders store the per-bag price,
Rush percent and platform percent they were booked at (migration `20261217000010_new_pricing.sql`).

## Robert's rules (his words, summarized)

1. **Price change.** Each bag is now $34.99 (3499 cents), so the 2-bag minimum is $69.98.
   - Round every computed amount to the nearest cent with `Math.round` on cents.
   - Rush adds 25 percent: 6998 x 0.25 = 1749.5, which rounds to 1750. The 2-bag Rush minimum is $87.48.
   - The Linen Concierge gets 86 percent of the final total, rounded to the nearest cent. For $69.98, the
     platform keeps round(6998 x 14 / 100) = 980 and the Linen Concierge gets 6018 ($60.18). That's the
     existing formula: platform share rounded, Linen Concierge gets the rest.
2. **Charge at booking.** The card is charged for the 2-bag minimum at booking ($69.98, or $87.48 with
   Rush) and saved for later. A booking is confirmed only after this payment succeeds.
3. **The price never goes down.**
   - At pickup, the final total uses the confirmed bag count, with fewer than 2 bags billed as 2. It
     includes specialty items and Rush.
   - If the final total is above what was already paid, the saved card is charged for the difference
     automatically. That's an off-session PaymentIntent, confirmed at once.
4. **If the extra charge fails:**
   - The Linen Concierge is told on the order page right after "Mark picked up", while still at the porch.
   - The customer is emailed a link (`/order/<id>/pay`) to pay the balance with another card.
   - **Default, pending Robert's confirmation:** the pickup still goes ahead and the bags are taken. The
     Linen Concierge's pay is sent after delivery once the balance is paid.
5. **"Under 2 bags ($10 delivery fee)" is removed everywhere.** No under-minimum fee exists any more.
   - The `delivery_fee_cents` column stays, always 0. The `under_minimum_fee_cents` setting is no longer
     used and is not shown on /admin/settings.
   - The booking API still accepts an old "Under 2 bags" value from a cached page, read as 1 bag and
     billed as the 2-bag minimum.
6. **Cancellations:**
   - Before a Linen Concierge accepts: full refund.
   - After acceptance and before pickup: refund all but the $10 late cancel fee (`late_cancel_fee_cents`).
   - No customer cancel after pickup.
   - No-show: keep the $10 fee and refund the rest.
   - An admin cancel follows the same rules by status.
   - A booking still awaiting payment after 24 hours is cancelled by the cron. No refund is due, because
     nothing was charged.
   - **Default, pending Robert's confirmation:** a booking outside the service area is charged like any
     other. If an admin cancels it, it gets a full refund.
7. **Card only.** Every Checkout session is `payment_method_types: ["card"]`, with no bank account (ACH)
   text for customers. Webhook handling for older bank payments can stay, but customers never see it.
8. **The Linen Concierge is paid 86 percent of the final total after delivery, as now.** On a late cancel or
   no-show they get their share of the fee, as now.
9. **Terms:** the customer authorizes the upfront charge and any extra charge at pickup (legal drafts,
   marked [ATTORNEY REVIEW]).
10. **Order tracker:** a "Payment received" step, showing the amount paid so far.
11. **Receipts:**
    - After every charge, a receipt is emailed and shown on the order page with a "Download receipt" button
      (a PDF).
    - After paying at booking, the customer always lands on a receipt page styled like
      porchpickuplaundry.com, with "View my order" and "Back to porchpickuplaundry.com" buttons.

## Booking flow

1. The marketing form POSTs to `/api/bookings`, as now. `createBooking`:
   - checks the form as now
   - creates the order with status `awaiting_payment` and a `payments` row (kind `booking`, status `pending`,
     amount = the 2-bag minimum plus Rush)
   - creates a Stripe Customer, stored on the order
   - creates a Checkout session in mode `payment` with:
     - `payment_method_types ["card"]`
     - `customer`
     - `payment_intent_data.setup_future_usage = "off_session"`
     - `transfer_group = order id`
     - metadata `{ order_id, payment_id }`
     - `success_url = <app>/order/<id>/receipt?session_id={CHECKOUT_SESSION_ID}`
     - `cancel_url = <app>/order/<id>/checkout-canceled`
   - sends **no** emails yet
2. **API response.** JSON `{ ok: true, orderId, checkoutUrl, statusUrl }`. The marketing page JavaScript
   sends the browser to `checkoutUrl`. A form POST without JavaScript gets a 303 redirect to `checkoutUrl`.
3. **Payment success,** from the `checkout.session.completed` webhook or the success page syncing the
   session itself (the same idempotent function):
   - the payment is marked `succeeded`, storing the charge id, card brand, last four and Stripe
     `receipt_url`
   - the order stores `stripe_payment_method_id`
   - the order moves from `awaiting_payment` to `pending`, `waiting_for_runners` or `pending_out_of_area`,
     worked out **now**, with a conditional update so it happens once
   - a status_change event is logged
   - the booking emails go out (customer confirmation, admin alert, Linen Concierge alerts) plus the
     receipt email
4. **Receipt page** `/order/<id>/receipt`:
   - Visible to the order's owner or an admin, or to anyone holding a `session_id` that belongs to one of
     this order's payments. The browser coming back from Checkout has one, so a guest needs no sign-in.
   - Styled like porchpickuplaundry.com: navy #1a2744, gold #b8942a, cream background, the logo, serif
     headings.
   - Shows "Payment received", the amount, date, card brand and last four, the breakdown, the order number,
     the pickup date and window, and one line on when the laundry is back.
   - Buttons: Download receipt (PDF), View my order (`/order/<id>`), Back to porchpickuplaundry.com.
   - If the payment is still processing (webhook late and the sync not yet paid), it shows "Confirming
     your payment" and asks the customer to reload.
5. **`/order/<id>/checkout-canceled`:** "Your booking is not confirmed yet", with a "Pay and confirm" button
   (`/order/<id>/pay`, which reopens Checkout for the pending booking payment) and Back to
   porchpickuplaundry.com.
6. **Hidden while unpaid:** Linen Concierges, the Available list, the unaccepted-order alerts and admin
   counts never see `awaiting_payment` orders. Admin can see them in the list, labeled "Awaiting payment".

## Pickup

`runnerAdvanceOrder` to `picked_up` with the bag count and specialty items:

1. Final pricing via `priceOrder`, with bags billed as max(bags, min_bags) and no under-minimum fee.
2. The invoice is created or updated: one row per order, as now, with `amount_cents` = the final total.
3. Extra = final total minus net paid (succeeded payments minus refunds).
   - If extra > 0, the saved card is charged off-session: a `payments` row of kind `pickup_extra`, with an
     idempotency key `pickup-extra-<order id>`.
     - **Success:** the invoice is paid, and a receipt is emailed.
     - **Failure:** decline, `requires_action` or Stripe unreachable. The payment is marked `failed`, the
       invoice stays unpaid, the customer gets the "update your card" email with the Pay link, and the
       Linen Concierge sees the warning.
   - If extra = 0, the invoice is paid at once, from the booking payment.
4. **Linen Concierge notice:**
   - "We charged the customer's card $X for the extra items. Total $Y." or "Nothing more to charge."
   - Or the red warning: "The customer's card was declined for the extra $X. We emailed them a link to pay.
     You can take the bags. Your pay is sent after delivery once it is paid."
5. **The picked-up email** shows the final total, what was charged, and either "nothing more to pay" or
   the Pay link if the charge failed.

## Balance payment (Pay link)

`/order/<id>/pay` opens Checkout for the unpaid balance (final total minus net paid):
- card only
- `setup_future_usage: off_session` on the same Stripe Customer, so the new card is saved
- a `payments` row of kind `balance`

While the order is `awaiting_payment`, the Pay link opens Checkout for the booking payment instead. Success
lands on the receipt page, and a receipt is emailed.

## Invoices and money

- **"Paid" is reached through payments:** the invoice is paid when the net paid is at least its amount. On
  that transition, `markInvoicePaid` runs as now, moving delivered to completed and triggering the
  transfer.
- **Net paid** = sum of succeeded payments minus their refunded cents.
- **Refunds** go through `stripe.refunds.create({ payment_intent, amount })`:
  - the idempotency key is `refund-<payment id>-<reason>`
  - `refunded_cents` is recorded on the payment
  - an order event is logged
  - the customer is emailed the refund amount in the cancel email
  - refunds come from the newest payment first, if there is more than one
- **Transfers across charges:**
  - The Linen Concierge's share may exceed any one charge, and Stripe's `source_transaction` cannot
    transfer more than that charge.
  - So an order's transfer is sent in parts, one per charge, each at most that charge's net amount, booking
    charge first.
  - `transfers` gets a `part` column (1, 2...) and a unique key on (order_id, part). The idempotency key is
    `transfer-<order id>-p<part>`.
  - Readers sum the parts per order: the admin order page, the payouts report, the Linen Concierge earnings
    page and order page.

## Schema (one new migration; never edit a pushed one)

- `order_status` gets the value `awaiting_payment`. This goes in its own migration file, because Postgres
  cannot use a new enum value in the transaction that adds it.
- New table `payments`:
  - `id`, `order_id`, `kind` (booking, pickup_extra, balance), `amount_cents`, `status` (pending,
    succeeded, failed)
  - `stripe_checkout_session_id`, `stripe_payment_intent_id`, `stripe_charge_id`
  - `card_brand`, `card_last4`, `receipt_url`, `refunded_cents`, `failure_message`, `receipt_emailed_at`
  - `created_at`, `paid_at`
  - RLS on, admins can read, writes are service role only.
- `orders` gets `stripe_customer_id` and `stripe_payment_method_id`.
- `transfers` gets `part`, as above.
- The `per_bag_cents` setting moves from 3500 to 3499, only where it is still 3500, so an admin's own value
  is kept. That also sets it for new databases. Change any code default too.

## Stripe client

- `StripeLike` and the mock get `customers.create`, `paymentIntents.create` (off-session), `refunds.create`
  and `paymentMethods.retrieve` if needed.
- The mock supports a card that declines off-session, so tests can cover rule 4. The mock card is always
  Visa 4242.

## Tests

Update the existing e2e and unit tests to the new prices and flow, and add tests for:
- booking creates `awaiting_payment` and no emails until paid
- paying confirms the order and lands on the receipt page (guest, by `session_id`)
- the extra charge at pickup succeeds; the extra charge at pickup fails, with the warning and the email
- fewer than 2 bags is billed as the minimum
- each cancellation refund case, and no-show
- a transfer split across two charges
- the tracker step
- Spanish versions of the receipt page and emails
- the cron cancelling unpaid bookings after 24 hours

The full suite must pass.

## Robert's decisions of 2026-12-17 (these replace the two defaults above)

1. **Outside the service area:**
   - The ZIP is checked before any payment. No order is charged, and none is created.
   - `/api/bookings` answers `{ ok: false, outOfArea: true, zip, message }`.
   - The page shows "We don't serve your area yet" and offers to take the customer's email for when we
     expand: `POST /api/waitlist` `{ email, zip, language }`, stored in a `waitlist` table.
   - The admins are emailed about each attempt and each sign-up.
2. **Card declined at pickup:**
   - The Linen Concierge still takes the bags.
   - After delivery, the Linen Concierge is paid 86 percent of the amount already collected (part 1), then
     the remainder when the balance is paid. The parts always add up to `runner_payout_cents`.
   - The saved card is retried automatically once a day for 3 days, and the customer is emailed each time.
   - The customer, matched by email, cannot make new bookings until the balance is paid. `/api/bookings`
     returns an error that includes the Pay link.
   - The admin order page shows the unpaid balance, what was collected, and the retries.
3. **Unpaid bookings:** still cancelled after 24 hours, with one reminder email after 1 hour that has the
   Pay link.

## Customer order links (c)

Every link a customer gets (all customer emails, the Pay link, Stripe's return and cancel pages, the receipt page's "View my order", My orders) carries `c`, the order's customer access (src/lib/order-access.ts): HMAC-SHA256 of "order-view:" + the order id with the server secret, the first 32 hex characters, checked in constant time. A valid `c` opens the customer's view of that one order (cancel, pay and tip too) whoever is signed in on the device: nobody, an admin or a Linen Concierge. The Linen Concierge who did the order still cannot tip themselves. It opens no admin or Linen Concierge page and no other order. `c` does not expire, like the receipt links. The tipping code in the "your laundry is back" email still expires with the 7-day tip window; that email's tip button carries both.

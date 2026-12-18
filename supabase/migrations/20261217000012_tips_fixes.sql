-- Tips, review fixes (follows 20261217000011_tips.sql, which is not edited).
--
-- 1. payments.stripe_refunded_cents: what Stripe says was refunded on each order charge (charge.refunded events,
--    for example a refund made in the Stripe dashboard). Only the tip refund flag reads it; every order money rule
--    keeps reading refunded_cents (refunds the app made).
-- 2. tips.refunded_cents / refunded_at: a tip charge refunded at Stripe. A fully refunded tip is never sent to the
--    Linen Concierge (transfer_status 'canceled'); a partly refunded one sends only what the customer kept paid.
-- 3. tips.reversed_cents and transfers.reversed_cents: transfers reversed at Stripe (transfer.reversed), taken off
--    the yearly totals of what was sent.
-- 4. tips.stripe_payment_method_id: the card a saved-card tip was charged to, so a charge whose answer was lost can
--    be sent again with the same idempotency key and the same parameters.
-- 5. tips.receipt_email_failures / runner_email_failures: a failed tip email is retried once by the cron.

alter table public.payments
  add column stripe_refunded_cents integer not null default 0 check (stripe_refunded_cents >= 0);

alter table public.transfers
  add column reversed_cents integer not null default 0 check (reversed_cents >= 0);

alter table public.tips
  add column refunded_cents integer not null default 0 check (refunded_cents >= 0),
  add column refunded_at timestamptz,
  add column reversed_cents integer not null default 0 check (reversed_cents >= 0),
  add column stripe_payment_method_id text,
  add column receipt_email_failures integer not null default 0 check (receipt_email_failures >= 0),
  add column runner_email_failures integer not null default 0 check (runner_email_failures >= 0),
  add constraint tips_refund_cap check (refunded_cents <= amount_cents),
  add constraint tips_reversal_cap check (reversed_cents <= transferred_cents);

-- 'canceled': the tip was refunded to the customer before it was sent, so it is never sent.
alter table public.tips drop constraint tips_transfer_status_check;
alter table public.tips
  add constraint tips_transfer_status_check check (transfer_status in ('none', 'pending', 'processing', 'transferred', 'failed', 'canceled'));

notify pgrst, 'reload schema';

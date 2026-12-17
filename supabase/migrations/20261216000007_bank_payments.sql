-- US bank account (ACH) payments at Stripe Checkout (2026-12-16).
-- A bank payment is confirmed by Stripe days after the customer finishes Checkout. While it clears the
-- invoice stays 'unpaid' but carries bank_payment_pending_since, so the Pay button is hidden and the
-- customer cannot pay twice. If the bank payment fails, the pending mark is cleared and the reason kept.
alter table public.invoices
  add column bank_payment_pending_since timestamptz,
  add column bank_payment_failed_at timestamptz,
  add column bank_payment_failure text;

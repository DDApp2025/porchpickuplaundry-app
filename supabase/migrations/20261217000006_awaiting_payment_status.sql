-- Upfront card payments (Robert, 2026-12-17; docs/UPFRONT_PAYMENTS.md). A booking waits in awaiting_payment
-- until its card payment succeeds, then moves to pending, waiting_for_runners or pending_out_of_area.
-- In its own file: Postgres cannot use a new enum value in the transaction that adds it.
alter type public.order_status add value if not exists 'awaiting_payment' before 'pending';

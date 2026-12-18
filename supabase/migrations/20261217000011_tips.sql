-- Tips (Robert, 2026-12-17 5:19 PM; LAUNCH_PLAN.md section 12): "We have to say our workers keep 100% of tips."
--
-- A tip is optional, opens when the order is delivered and stays open for 7 days, and is charged to the card on
-- file (or, if that card fails or there is none, to another card through Stripe Checkout). The Linen Concierge
-- receives the whole tip; the platform takes no share and pays the card fee on it.
--
-- Tips live in their own table, not in payments, on purpose: every money rule of the order (the invoice, the
-- 90/10 split, refunds of what was paid above what is owed, cancel refunds, the unpaid-balance booking block and
-- the order's transfer parts) reads payments and transfers, so a tip can never be counted, refunded or capped by
-- any of them. A tip has its own charge and its own single transfer, recorded on its row.

create table public.tips (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  runner_id uuid references public.runners (id) on delete set null,
  -- $1.00 to $100.00, whole cents.
  amount_cents integer not null check (amount_cents between 100 and 10000),
  status text not null default 'pending' check (status in ('pending', 'succeeded', 'failed')),
  -- saved_card: charged off-session to the card on file. checkout: paid through a Stripe Checkout page.
  method text not null check (method in ('saved_card', 'checkout')),
  -- Each Checkout page opened for the tip counts one (part of its idempotency key).
  attempts integer not null default 0 check (attempts >= 0),
  stripe_checkout_session_id text,
  stripe_payment_intent_id text,
  stripe_charge_id text,
  card_brand text,
  card_last4 text,
  receipt_url text,
  failure_message text,
  paid_at timestamptz,
  receipt_emailed_at timestamptz,
  runner_emailed_at timestamptz,
  -- The one transfer of the whole tip to the Linen Concierge.
  transfer_status text not null default 'none' check (transfer_status in ('none', 'pending', 'processing', 'transferred', 'failed')),
  transfer_attempts integer not null default 0 check (transfer_attempts >= 0),
  transferred_cents integer not null default 0 check (transferred_cents >= 0),
  stripe_transfer_id text,
  transfer_failure text,
  transferred_at timestamptz,
  -- Set when the order was refunded in full after the tip was paid: the tip is never pulled back
  -- automatically, the admin decides.
  refund_flagged_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A tip is never sent for more than it is.
  constraint tips_transfer_cap check (transferred_cents <= amount_cents)
);

-- One tip per order, enforced by the database: two tabs, a double click or a retry cannot make a second one.
create unique index tips_order_idx on public.tips (order_id);
create unique index tips_session_idx on public.tips (stripe_checkout_session_id) where stripe_checkout_session_id is not null;
create unique index tips_intent_idx on public.tips (stripe_payment_intent_id) where stripe_payment_intent_id is not null;
create unique index tips_transfer_idx on public.tips (stripe_transfer_id) where stripe_transfer_id is not null;
create index tips_runner_idx on public.tips (runner_id, paid_at);

create trigger tips_set_updated_at before update on public.tips
  for each row execute function public.set_updated_at();

alter table public.tips enable row level security;
-- Admins read; every write happens server side with the service role.
create policy tips_admin_select on public.tips
  for select to authenticated using (public.is_admin());

notify pgrst, 'reload schema';

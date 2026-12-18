-- Upfront card payments (Robert, 2026-12-17; docs/UPFRONT_PAYMENTS.md).
--   The card is charged the 2-bag minimum at booking and saved; any extra is charged to the saved card at pickup.
--   Each charge is a row in payments. Refunds are recorded on the payment they came from.

-- 1. One row per card charge (booking, extra at pickup, or a balance paid through the Pay link).
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  kind text not null check (kind in ('booking', 'pickup_extra', 'balance')),
  amount_cents integer not null check (amount_cents > 0),
  status text not null default 'pending' check (status in ('pending', 'succeeded', 'failed')),
  stripe_checkout_session_id text,
  stripe_payment_intent_id text,
  stripe_charge_id text,
  card_brand text,
  card_last4 text,
  receipt_url text,
  refunded_cents integer not null default 0 check (refunded_cents >= 0),
  failure_message text,
  receipt_emailed_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index payments_order_idx on public.payments (order_id, created_at);
create unique index payments_session_idx on public.payments (stripe_checkout_session_id) where stripe_checkout_session_id is not null;
create unique index payments_intent_idx on public.payments (stripe_payment_intent_id) where stripe_payment_intent_id is not null;

create trigger payments_set_updated_at before update on public.payments
  for each row execute function public.set_updated_at();

alter table public.payments enable row level security;
-- Admins read; every write happens server side with the service role.
create policy payments_admin_select on public.payments
  for select to authenticated using (public.is_admin());

-- 2. The Stripe Customer and the saved card of each order.
alter table public.orders
  add column if not exists stripe_customer_id text,
  add column if not exists stripe_payment_method_id text;

-- 3. A Linen Concierge's share can be larger than any one charge, and a transfer from a charge
--    (source_transaction) cannot be larger than that charge, so a transfer is sent in parts, one per charge.
alter table public.transfers add column if not exists part smallint not null default 1 check (part >= 1);
drop index if exists public.transfers_order_idx;
create unique index transfers_order_part_idx on public.transfers (order_id, part);

-- 4. Each bag is $34.99 (was $35.00). Only changes the old default, so a price an admin set is kept.
update public.settings set value = '3499'::jsonb where key = 'per_bag_cents' and value = '3500'::jsonb;

-- PostgREST caches the schema; reload so the API sees the new table and columns at once.
notify pgrst, 'reload schema';

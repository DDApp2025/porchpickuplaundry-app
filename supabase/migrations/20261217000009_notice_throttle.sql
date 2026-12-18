-- Rate limits for emails a public form can set off (src/lib/throttle.ts): the Pay link email to a customer who
-- tries to book with an unpaid balance (at most once an hour) and the admin email about a booking attempt outside
-- the service area (at most once a day per email and ZIP). One row per kind and key, holding the last send.
create table public.notice_throttle (
  kind text not null,
  key text not null,
  sent_at timestamptz not null default now(),
  primary key (kind, key)
);

-- Server only (service role): no policies, so nobody else can read or write it.
alter table public.notice_throttle enable row level security;

notify pgrst, 'reload schema';

-- Serializes the Linen Concierge transfers of one order (src/lib/transfers.ts): delivery (a partial share when the
-- balance is unpaid) and the balance payment must not plan transfer parts at the same time. A lease, not a lock:
-- a holder that died is taken over after two minutes.
alter table public.orders add column if not exists transfer_lock_at timestamptz;

notify pgrst, 'reload schema';

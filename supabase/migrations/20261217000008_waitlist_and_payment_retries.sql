-- Robert's 2026-12-17 payment defaults (docs/UPFRONT_PAYMENTS.md):
--   1. Bookings outside the service area are refused before any payment; people can join a waitlist.
--   2. A card declined at pickup is retried once a day for 3 days (orders.extra_charge_*).
--   3. One reminder email 1 hour after a booking that was never paid (orders.payment_reminder_sent_at).

-- Waitlist: an email and ZIP to tell when the service reaches that area. Service role only (no policies).
create table if not exists public.waitlist (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  zip text not null,
  language text not null default 'en' check (language in ('en', 'es')),
  created_at timestamptz not null default now()
);
create unique index if not exists waitlist_email_zip_idx on public.waitlist (lower(email), zip);
alter table public.waitlist enable row level security;

-- Retries of the saved card after the extra charge at pickup was declined: how many retries were made (at
-- most 3) and when the card was last tried (the pickup attempt or the latest retry).
alter table public.orders add column if not exists extra_charge_retries smallint not null default 0;
alter table public.orders add column if not exists extra_charge_last_attempt_at timestamptz;

-- The one reminder to finish paying a booking (sent once, 1 hour after booking).
alter table public.orders add column if not exists payment_reminder_sent_at timestamptz;

notify pgrst, 'reload schema';

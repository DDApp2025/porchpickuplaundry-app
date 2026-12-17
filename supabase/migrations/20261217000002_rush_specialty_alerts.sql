-- Rush service, specialty items, the unaccepted order alert and the 14 percent platform fee (2026-12-17).

-- 1. Rush service: the customer chooses it when booking. rush_fee_cents is 25 percent of the order
--    subtotal (bags, under minimum delivery fee and specialty items). It is part of total_cents, so the
--    Runner's 86 percent includes it.
alter table public.orders
  add column rush boolean not null default false,
  add column rush_fee_cents integer not null default 0 check (rush_fee_cents >= 0);

-- 2. Specialty items the Runner adds at pickup (comforters, dog beds, large blankets).
--    specialty_items is a list of {kind, label, count, unit_cents}, with the unit price frozen at pickup,
--    so a later price change on /admin/settings does not change an order already picked up.
--    specialty_cents is their total and is part of total_cents.
alter table public.orders
  add column specialty_items jsonb not null default '[]'::jsonb check (jsonb_typeof(specialty_items) = 'array'),
  add column specialty_cents integer not null default 0 check (specialty_cents >= 0);

-- 3. Unaccepted order alert. pending_since is when the order last became open to Runners (status
--    pending), kept by a trigger so every path (booking, launch, release, admin) is covered.
--    unaccepted_alert_at is when admins were last emailed that no Runner accepted it; a new alert is due
--    only when it is older than pending_since (for example after a Runner releases the order).
alter table public.orders
  add column pending_since timestamptz,
  add column unaccepted_alert_at timestamptz;

update public.orders set pending_since = now() where status = 'pending';

create or replace function public.set_pending_since()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'pending' and (tg_op = 'INSERT' or old.status is distinct from 'pending') then
    new.pending_since := now();
  end if;
  return new;
end;
$$;

create trigger orders_pending_since
  before insert or update of status on public.orders
  for each row execute function public.set_pending_since();

create index orders_pending_since_idx on public.orders (pending_since) where status = 'pending';

-- 4. Specialty item prices, editable on /admin/settings.
insert into public.settings (key, value) values
  ('comforter_cents', '3000'::jsonb),
  ('dog_bed_cents', '2000'::jsonb),
  ('large_blanket_cents', '1500'::jsonb)
on conflict (key) do nothing;

-- 5. Platform fee: Robert decided on 2026-12-16 that the platform keeps 14 percent and the Runner gets
--    86 percent (it was 11 and 89). The live database already has 14; this makes a fresh database start
--    at 14 too. It only changes the old default, so a value an admin set on /admin/settings is kept.
update public.settings set value = '14'::jsonb
where key = 'platform_fee_pct' and value = '11'::jsonb;

-- 6. Rush means same day (Robert, 2026-12-17 12:38 AM): a Rush order is due back by 8 PM Las Vegas time on
--    its pickup date. rush_late_alert_at is when admins were emailed that it was not delivered by then,
--    claimed with a conditional update so the email goes out once.
alter table public.orders
  add column rush_late_alert_at timestamptz;

create index orders_rush_open_idx on public.orders (pickup_date)
  where rush and status not in ('delivered', 'completed', 'canceled', 'no_show');

-- 7. English and Spanish (Robert, 2026-12-16 10:23 PM): each Runner's and each order's language, so emails
--    go out in the language the person chose. A two letter code; the app falls back to English for any
--    language it does not offer.
alter table public.runners
  add column language text not null default 'en' check (language ~ '^[a-z]{2}$');
alter table public.orders
  add column language text not null default 'en' check (language ~ '^[a-z]{2}$');

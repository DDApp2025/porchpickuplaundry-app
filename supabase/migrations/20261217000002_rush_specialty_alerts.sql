-- Rush service, specialty items and the unaccepted order alert (2026-12-17).

-- 1. Rush service: the customer chooses it when booking. rush_fee_cents is 25 percent of the order
--    subtotal (bags, under minimum delivery fee and specialty items). It is part of total_cents, so the
--    Runner's 89 percent includes it.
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

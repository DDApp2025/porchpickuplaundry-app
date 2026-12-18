-- New pricing (Robert, 2026-12-17 5:17 PM): $17.99 per bag (2 bag minimum $35.98), Rush is double the regular
-- price (Rush extra 100 percent, was 25), the Linen Concierge gets 90 percent and the platform 10 (was 86 and 14).
-- Specialty items are unchanged.
--
-- Orders already in the database keep the prices they were booked at. Each order already stored its price per
-- bag; it now also stores its Rush percent and platform fee percent, so a pickup, an invoice line or a transfer
-- for an order booked before this change still uses the old numbers.

-- 1. The percents each order was booked at.
alter table public.orders add column if not exists rush_pct integer;
alter table public.orders add column if not exists platform_fee_pct integer;

-- 2. Backfill every existing order with the numbers in force when it was booked: Rush was always 25 percent.
--    The platform percent is read back from the order's own stored split where it has a total (orders booked
--    when it was 11 keep 11), otherwise the current setting (14 before this update).
update public.orders set rush_pct = 25 where rush_pct is null;
update public.orders
set platform_fee_pct = case
  when total_cents > 0 then round(platform_fee_cents * 100.0 / total_cents)::integer
  else coalesce((select (value #>> '{}')::integer from public.settings where key = 'platform_fee_pct'), 14)
end
where platform_fee_pct is null;

-- 3. The new settings. Each update only changes the old default, so a value an admin set on /admin/settings is kept.
update public.settings set value = '1799'::jsonb where key = 'per_bag_cents' and value = '3499'::jsonb;
update public.settings set value = '10'::jsonb where key = 'platform_fee_pct' and value = '14'::jsonb;
insert into public.settings (key, value) values ('rush_pct', '100'::jsonb) on conflict (key) do nothing;

-- 4. New orders start from the new defaults if the app ever inserts one without the percents.
alter table public.orders alter column per_bag_cents set default 1799;

notify pgrst, 'reload schema';

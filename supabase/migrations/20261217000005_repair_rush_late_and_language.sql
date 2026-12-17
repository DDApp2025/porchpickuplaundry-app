-- Repair. Sections 6 and 7 were added to 20261217000002_rush_specialty_alerts.sql after that file had
-- already been pushed to the cloud database, so the cloud never got them (the migration was recorded as
-- applied). Found in Part D: the Pay link failed ("Order not found": orders.language did not exist) and the
-- 15 minute cron failed (orders.rush_late_alert_at did not exist). Same statements, written so they do
-- nothing where the columns already exist (local databases and new databases built from 000002).

alter table public.orders
  add column if not exists rush_late_alert_at timestamptz;

create index if not exists orders_rush_open_idx on public.orders (pickup_date)
  where rush and status not in ('delivered', 'completed', 'canceled', 'no_show');

alter table public.runners
  add column if not exists language text not null default 'en' check (language ~ '^[a-z]{2}$');
alter table public.orders
  add column if not exists language text not null default 'en' check (language ~ '^[a-z]{2}$');

-- PostgREST caches the schema; tell it to reload so the API sees the new columns at once.
notify pgrst, 'reload schema';

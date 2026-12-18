-- Distance from home replaces ZIP and area selection for Linen Concierges (Robert, 2026-12-17).
-- A Linen Concierge chooses how far they will travel: 3, 5, 10 or 15 miles from the ZIP of their home address.
-- Pickups within that distance are listed first; farther pickups are still listed (labeled "Outside your usual
-- area") and can still be accepted. Distances come from ZIP center points in the app (src/lib/zip-centers.ts).

-- 1. The distance each Linen Concierge will travel. Existing Linen Concierges start at 10 miles.
alter table public.runners add column if not exists travel_miles integer not null default 10;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'runners_travel_miles_check') then
    alter table public.runners add constraint runners_travel_miles_check check (travel_miles in (3, 5, 10, 15));
  end if;
end;
$$;

-- 2. The home point is the ZIP already stored in runners.home_address ->> 'zip'. No new column.
--    service_zips is kept (data is not dropped) but is no longer read or written by the app.
comment on column public.runners.service_zips is
  'No longer used (2026-12-17): replaced by travel_miles and the ZIP of home_address. Kept for history; see DEFERRED.md.';

-- 3. Accepting no longer requires the order's ZIP to be in service_zips: any approved Linen Concierge with Stripe
--    set up can accept any pending order (first accept wins). Same function as 20261217000004 otherwise.
create or replace function public.claim_order(p_order_id uuid)
returns setof public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_runner public.runners%rowtype;
  v_order public.orders%rowtype;
begin
  select * into v_runner from public.runners
  where profile_id = auth.uid() and status = 'approved'
  limit 1;

  if v_runner.id is null then
    raise exception 'Only approved Linen Concierges can accept orders' using errcode = '42501';
  end if;

  if not v_runner.stripe_ready then
    raise exception 'Add your bank account before accepting orders' using errcode = '42501';
  end if;

  update public.orders o
     set status = 'accepted',
         runner_id = v_runner.id,
         accepted_at = now()
   where o.id = p_order_id
     and o.status = 'pending'
     and o.runner_id is null
  returning o.* into v_order;

  if v_order.id is null then
    return;
  end if;

  insert into public.order_events (order_id, event_type, from_status, to_status, note, actor_id)
  values (v_order.id, 'status_change', 'pending', 'accepted', 'Accepted by Linen Concierge', auth.uid());

  return next v_order;
end;
$$;

revoke all on function public.claim_order(uuid) from public, anon;
grant execute on function public.claim_order(uuid) to authenticated, service_role;

-- 4. Orders a Linen Concierge may read directly. Before, an approved Linen Concierge could read whole pending
--    order rows (customer name, phone, street) in their service ZIPs. Widening that to every pending order would
--    expose more customer details, so the pending branch is removed instead: the Available list is now loaded by
--    the server with only the columns a Linen Concierge may see before accepting (no name, phone or street).
--    Linen Concierges still read their own orders.
drop policy if exists orders_select on public.orders;
create policy orders_select on public.orders
  for select to authenticated
  using (
    public.is_admin()
    or customer_id in (select public.current_customer_ids())
    or (email is not null and lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')))
    or (runner_id is not null and runner_id = public.current_runner_id())
  );

notify pgrst, 'reload schema';

-- Item 18 follow-up: the order history note written when a Linen Concierge accepts said "Accepted by Runner".
-- Linen Concierges see this note on their order page. Same function as 20261216000006 section 5, with the
-- note and messages renamed. Existing notes are renamed too.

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
     and o.zip = any (v_runner.service_zips)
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

update public.order_events set note = 'Accepted by Linen Concierge' where note = 'Accepted by Runner';

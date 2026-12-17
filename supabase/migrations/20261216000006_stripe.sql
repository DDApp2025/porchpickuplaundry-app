-- Stripe payments and payouts (2026-12-16). Replaces the manual payment handles and the weekly manual payout.
--   Customers pay the platform through Stripe Checkout (full total).
--   Runners onboard with Stripe Connect Express; the platform transfers each order's Runner share
--   (orders.runner_payout_cents) to the Runner's connected account once the order is delivered and paid.
-- See RUNLOG.md (entries tagged "Stripe") for every decision.

-- ---------------------------------------------------------------------------
-- 1. Runners: Stripe Connect Express account and its status. The old payout method fields are removed.
-- ---------------------------------------------------------------------------
alter table public.runners
  add column stripe_account_id text,
  add column stripe_details_submitted boolean not null default false,
  add column stripe_payouts_enabled boolean not null default false,
  add column stripe_transfers_active boolean not null default false,
  add column stripe_requirements jsonb not null default '[]'::jsonb,
  add column stripe_updated_at timestamptz,
  -- A Runner can accept orders only when Stripe can both receive transfers and pay out to their bank.
  add column stripe_ready boolean generated always as (stripe_payouts_enabled and stripe_transfers_active) stored;

create unique index runners_stripe_account_idx on public.runners (stripe_account_id) where stripe_account_id is not null;
create index runners_stripe_ready_idx on public.runners (status, stripe_ready);

alter table public.runners drop column payout_method, drop column payout_handle;

-- Applicants may insert only a plain pending application: no Stripe account or status of their own.
drop policy runners_applicant_insert on public.runners;
create policy runners_applicant_insert on public.runners
  for insert to anon, authenticated
  with check (
    status = 'pending' and approved_at is null and approved_by is null
    and stripe_account_id is null
    and not stripe_details_submitted and not stripe_payouts_enabled and not stripe_transfers_active
  );

-- ---------------------------------------------------------------------------
-- 2. Runner documents: the tax form is no longer collected (Stripe collects tax details during onboarding).
--    The document type is removed from the enum so no code path can store it.
-- ---------------------------------------------------------------------------
delete from public.runner_documents where type::text = 'w9';
alter type public.runner_document_type rename to runner_document_type_old;
create type public.runner_document_type as enum ('drivers_license', 'vehicle_reg', 'insurance_card', 'equipment_photo');
alter table public.runner_documents
  alter column type type public.runner_document_type using type::text::public.runner_document_type;
drop type public.runner_document_type_old;

-- ---------------------------------------------------------------------------
-- 3. Invoices: paid through Stripe Checkout ('stripe'), or marked paid by an admin outside Stripe ('other').
--    Any earlier method value becomes 'other'.
-- ---------------------------------------------------------------------------
alter type public.invoice_method rename to invoice_method_old;
create type public.invoice_method as enum ('stripe', 'other');
alter table public.invoices
  alter column method type public.invoice_method
  using (case when method is null then null else 'other' end)::public.invoice_method;
drop type public.invoice_method_old;

alter table public.invoices
  add column stripe_checkout_session_id text,
  add column stripe_checkout_url text,
  add column stripe_checkout_expires_at timestamptz,
  add column stripe_payment_intent_id text,
  add column stripe_charge_id text;
create unique index invoices_payment_intent_idx on public.invoices (stripe_payment_intent_id) where stripe_payment_intent_id is not null;

-- ---------------------------------------------------------------------------
-- 4. Weekly manual payouts are replaced by one Stripe transfer per order.
-- ---------------------------------------------------------------------------
drop table public.payout_lines;
drop table public.payouts;
drop type public.payout_status;
drop type public.payout_method;

create type public.transfer_status as enum ('pending', 'processing', 'transferred', 'failed');

-- One row per order that pays a Runner. order_id is unique, so an order can never be transferred twice.
--   pending      waiting for something outside our control (for example the Runner's Stripe setup); reason in failure_reason
--   processing   a transfer request is on its way to Stripe
--   transferred  Stripe accepted the transfer (stripe_transfer_id)
--   failed       Stripe refused it; reason in failure_reason; an admin can retry from /admin/payouts
create table public.transfers (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  runner_id uuid not null references public.runners (id) on delete cascade,
  amount_cents integer not null check (amount_cents > 0),
  stripe_account_id text,
  stripe_transfer_id text,
  source_charge_id text,
  status public.transfer_status not null default 'pending',
  failure_reason text,
  attempts integer not null default 0,
  transferred_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index transfers_order_idx on public.transfers (order_id);
create unique index transfers_stripe_idx on public.transfers (stripe_transfer_id) where stripe_transfer_id is not null;
create index transfers_runner_idx on public.transfers (runner_id, created_at desc);
create index transfers_status_idx on public.transfers (status);

create trigger transfers_set_updated_at before update on public.transfers
  for each row execute function public.set_updated_at();

alter table public.transfers enable row level security;

-- transfers: admins all; Runners read their own. Writes happen server side with the service role.
create policy transfers_select on public.transfers
  for select to authenticated
  using (public.is_admin() or runner_id = public.current_runner_id());
create policy transfers_admin_write on public.transfers
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- 5. claim_order: only approved Runners whose Stripe account can receive transfers may accept orders.
-- ---------------------------------------------------------------------------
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
    raise exception 'Only approved Runners can accept orders' using errcode = '42501';
  end if;

  if not v_runner.stripe_ready then
    raise exception 'Finish setting up payouts with Stripe before accepting orders' using errcode = '42501';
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
  values (v_order.id, 'status_change', 'pending', 'accepted', 'Accepted by Runner', auth.uid());

  return next v_order;
end;
$$;

revoke all on function public.claim_order(uuid) from public, anon;
grant execute on function public.claim_order(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Settings: the manual payment handles are no longer used.
-- ---------------------------------------------------------------------------
delete from public.settings where key in ('payment_zelle', 'payment_venmo');

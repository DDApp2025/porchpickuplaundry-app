-- Porch Pickup Laundry marketplace: helper functions, auth trigger, order claim, Row Level Security

-- ---------------------------------------------------------------------------
-- Helper: is the signed-in user an admin?
-- An admin is anyone whose email is in settings.admin_emails, or whose profile role is admin.
-- ---------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    exists (
      select 1
      from public.settings s,
           jsonb_array_elements_text(s.value) as e(email)
      where s.key = 'admin_emails'
        and lower(e.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
    or exists (
      select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
    ),
    false
  );
$$;

-- ---------------------------------------------------------------------------
-- Helper: the runners.id of the signed-in user (any status), or null
-- ---------------------------------------------------------------------------
create or replace function public.current_runner_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select r.id from public.runners r where r.profile_id = auth.uid() limit 1;
$$;

-- ---------------------------------------------------------------------------
-- Helper: the runners row of the signed-in user if they are approved
-- ---------------------------------------------------------------------------
create or replace function public.current_approved_runner_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select r.id from public.runners r
  where r.profile_id = auth.uid() and r.status = 'approved'
  limit 1;
$$;

-- ---------------------------------------------------------------------------
-- Helper: the service ZIPs of the signed-in approved Runner
-- ---------------------------------------------------------------------------
create or replace function public.current_runner_zips()
returns text[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select r.service_zips from public.runners r
      where r.profile_id = auth.uid() and r.status = 'approved' limit 1),
    '{}'::text[]
  );
$$;

-- ---------------------------------------------------------------------------
-- Helper: customers.id values that belong to the signed-in user
-- ---------------------------------------------------------------------------
create or replace function public.current_customer_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select c.id from public.customers c where c.profile_id = auth.uid();
$$;

-- ---------------------------------------------------------------------------
-- New auth user: create a profile and pick a role.
-- admin if the email is on the admin allowlist, runner if a runners row has this email,
-- otherwise customer. Runner and customer rows are linked to the new profile.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role public.user_role := 'customer';
  v_email text := lower(coalesce(new.email, ''));
begin
  if exists (
    select 1 from public.settings s, jsonb_array_elements_text(s.value) as e(email)
    where s.key = 'admin_emails' and lower(e.email) = v_email
  ) then
    v_role := 'admin';
  elsif exists (select 1 from public.runners r where lower(r.email) = v_email) then
    v_role := 'runner';
  end if;

  insert into public.profiles (id, role, email)
  values (new.id, v_role, v_email)
  on conflict (id) do nothing;

  update public.runners set profile_id = new.id
  where lower(email) = v_email and profile_id is null;

  update public.customers set profile_id = new.id
  where lower(email) = v_email and profile_id is null;

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- claim_order: first-accept-wins. Atomically moves a pending order in the Runner's
-- service area to accepted. Returns the claimed row, or no row if someone else won.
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
-- Row Level Security
-- Server code that must act outside these rules uses the service role key, which bypasses RLS.
-- ---------------------------------------------------------------------------
alter table public.settings enable row level security;
alter table public.profiles enable row level security;
alter table public.customers enable row level security;
alter table public.runners enable row level security;
alter table public.runner_documents enable row level security;
alter table public.runner_events enable row level security;
alter table public.orders enable row level security;
alter table public.order_events enable row level security;
alter table public.invoices enable row level security;
alter table public.payouts enable row level security;
alter table public.payout_lines enable row level security;
alter table public.login_links enable row level security;
alter table public.email_log enable row level security;

-- settings: admin only
create policy settings_admin_all on public.settings
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- profiles: own row, admins all
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = auth.uid() or public.is_admin());
create policy profiles_admin_update on public.profiles
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- customers: own rows, admins all
create policy customers_select_own on public.customers
  for select to authenticated using (profile_id = auth.uid() or public.is_admin());
create policy customers_admin_write on public.customers
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- runners: own row, admins all, applicants may insert a pending application
create policy runners_select_own on public.runners
  for select to authenticated using (profile_id = auth.uid() or public.is_admin());
create policy runners_applicant_insert on public.runners
  for insert to anon, authenticated
  with check (status = 'pending' and approved_at is null and approved_by is null);
create policy runners_admin_update on public.runners
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- runner_documents: Runner reads and inserts own (unverified), admins all.
-- Verify fields (verified_at, verified_by) can only be set by admins: Runners have no update policy
-- and their inserts must leave the verify fields empty.
create policy runner_documents_select on public.runner_documents
  for select to authenticated
  using (runner_id = public.current_runner_id() or public.is_admin());
create policy runner_documents_insert_own on public.runner_documents
  for insert to authenticated
  with check (
    (runner_id = public.current_runner_id() and verified_at is null and verified_by is null)
    or public.is_admin()
  );
create policy runner_documents_admin_update on public.runner_documents
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- runner_events: Runner reads own, admins all; writes via service role only
create policy runner_events_select on public.runner_events
  for select to authenticated
  using (runner_id = public.current_runner_id() or public.is_admin());

-- orders:
--   customers read orders linked to their customer record or sent from their signed-in email
--   approved Runners read pending orders in their service area plus their own orders
--   admins read all
create policy orders_select on public.orders
  for select to authenticated
  using (
    public.is_admin()
    or customer_id in (select public.current_customer_ids())
    or (email is not null and lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')))
    or (runner_id is not null and runner_id = public.current_runner_id())
    or (
      status = 'pending'
      and public.current_approved_runner_id() is not null
      and zip = any (public.current_runner_zips())
    )
  );
create policy orders_admin_write on public.orders
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- order_events: reads follow order visibility; inserts by service role only
create policy order_events_select on public.order_events
  for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id));

-- invoices: admins write; customers read their own
create policy invoices_select on public.invoices
  for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.orders o
      where o.id = order_id
        and (
          o.customer_id in (select public.current_customer_ids())
          or (o.email is not null and lower(o.email) = lower(coalesce(auth.jwt() ->> 'email', '')))
        )
    )
  );
create policy invoices_admin_write on public.invoices
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- payouts: admins write; Runners read their own
create policy payouts_select on public.payouts
  for select to authenticated
  using (public.is_admin() or runner_id = public.current_runner_id());
create policy payouts_admin_write on public.payouts
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- payout_lines: admins write; Runners read lines of their own payouts
create policy payout_lines_select on public.payout_lines
  for select to authenticated
  using (
    public.is_admin()
    or exists (select 1 from public.payouts p where p.id = payout_id and p.runner_id = public.current_runner_id())
  );
create policy payout_lines_admin_write on public.payout_lines
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- login_links: no client access at all (service role only)
-- email_log: admins read
create policy email_log_admin_select on public.email_log
  for select to authenticated using (public.is_admin());

-- ---------------------------------------------------------------------------
-- Storage: private bucket for Runner documents
-- Files are stored as <runner_id>/<type>-<random>.<ext>. Reads go through signed URLs created server side.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('runner-docs', 'runner-docs', false, 10485760, array['image/jpeg', 'image/png', 'application/pdf'])
on conflict (id) do nothing;

create policy runner_docs_admin_read on storage.objects
  for select to authenticated
  using (bucket_id = 'runner-docs' and public.is_admin());

create policy runner_docs_runner_read_own on storage.objects
  for select to authenticated
  using (
    bucket_id = 'runner-docs'
    and (storage.foldername(name))[1] = public.current_runner_id()::text
  );

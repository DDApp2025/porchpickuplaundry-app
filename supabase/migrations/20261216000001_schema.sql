-- Porch Pickup Laundry marketplace: core schema
-- All primary keys are UUIDs. All tables carry created_at and updated_at (maintained by trigger).

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.user_role as enum ('customer', 'runner', 'admin');
create type public.runner_status as enum ('pending', 'needs_info', 'approved', 'suspended', 'rejected');
create type public.payout_method as enum ('zelle', 'venmo');
create type public.runner_document_type as enum ('drivers_license', 'vehicle_reg', 'insurance_card', 'equipment_photo', 'w9');
create type public.pickup_window as enum ('am', 'pm');
create type public.order_status as enum (
  'pending', 'pending_out_of_area', 'waiting_for_runners', 'accepted', 'picked_up',
  'washing', 'out_for_delivery', 'delivered', 'completed', 'canceled', 'no_show'
);
create type public.order_event_type as enum ('status_change', 'note', 'issue_reported', 'bag_count_adjusted');
create type public.invoice_status as enum ('unpaid', 'paid', 'waived');
create type public.invoice_method as enum ('zelle', 'venmo', 'other');
create type public.payout_status as enum ('pending', 'paid');

-- ---------------------------------------------------------------------------
-- updated_at trigger
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- settings
-- ---------------------------------------------------------------------------
create table public.settings (
  key text primary key,
  value jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- profiles (mirrors auth.users)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.user_role not null default 'customer',
  email text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_email_idx on public.profiles (lower(email));

-- ---------------------------------------------------------------------------
-- customers
-- ---------------------------------------------------------------------------
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles (id) on delete set null,
  name text not null,
  email text,
  phone text,
  addresses jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index customers_profile_idx on public.customers (profile_id);
create unique index customers_email_idx on public.customers (lower(email)) where email is not null;

-- ---------------------------------------------------------------------------
-- runners
-- ---------------------------------------------------------------------------
create table public.runners (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles (id) on delete set null,
  name text not null,
  email text not null,
  phone text not null,
  home_address jsonb not null default '{}'::jsonb,
  service_zips text[] not null default '{}',
  vehicle jsonb not null default '{}'::jsonb,
  insurance jsonb not null default '{}'::jsonb,
  washer jsonb not null default '{}'::jsonb,
  dryer jsonb not null default '{}'::jsonb,
  reference jsonb not null default '{}'::jsonb,
  status public.runner_status not null default 'pending',
  approved_at timestamptz,
  approved_by uuid references public.profiles (id) on delete set null,
  rejected_reason text,
  payout_method public.payout_method,
  payout_handle text,
  agreements jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index runners_email_idx on public.runners (lower(email));
create index runners_profile_idx on public.runners (profile_id);
create index runners_status_idx on public.runners (status);

-- ---------------------------------------------------------------------------
-- runner_documents
-- ---------------------------------------------------------------------------
create table public.runner_documents (
  id uuid primary key default gen_random_uuid(),
  runner_id uuid not null references public.runners (id) on delete cascade,
  type public.runner_document_type not null,
  storage_path text not null,
  original_filename text,
  mime_type text,
  uploaded_at timestamptz not null default now(),
  verified_at timestamptz,
  verified_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index runner_documents_runner_idx on public.runner_documents (runner_id);

-- ---------------------------------------------------------------------------
-- runner_events (audit log for Runner lifecycle)
-- ---------------------------------------------------------------------------
create table public.runner_events (
  id uuid primary key default gen_random_uuid(),
  runner_id uuid not null references public.runners (id) on delete cascade,
  event_type text not null,
  from_status public.runner_status,
  to_status public.runner_status,
  note text,
  actor_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index runner_events_runner_idx on public.runner_events (runner_id, created_at desc);

-- ---------------------------------------------------------------------------
-- orders
-- ---------------------------------------------------------------------------
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers (id) on delete set null,
  name text not null,
  phone text not null,
  email text,
  street text not null,
  city text not null,
  state text not null default 'NV',
  zip text not null,
  pickup_date date not null,
  "window" public.pickup_window not null,
  estimated_bags integer not null check (estimated_bags >= 1),
  actual_bags integer check (actual_bags >= 1),
  order_details text,
  status public.order_status not null default 'pending',
  runner_id uuid references public.runners (id) on delete set null,
  accepted_at timestamptz,
  picked_up_at timestamptz,
  delivered_at timestamptz,
  completed_at timestamptz,
  canceled_at timestamptz,
  canceled_reason text,
  per_bag_cents integer not null default 3500,
  delivery_fee_cents integer not null default 0,
  late_cancel_fee_cents integer not null default 0,
  total_cents integer not null default 0,
  platform_fee_cents integer not null default 0,
  runner_payout_cents integer not null default 0,
  source text not null default 'marketing_site',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index orders_status_idx on public.orders (status);
create index orders_zip_idx on public.orders (zip);
create index orders_runner_idx on public.orders (runner_id);
create index orders_customer_idx on public.orders (customer_id);
create index orders_email_idx on public.orders (lower(email));

-- ---------------------------------------------------------------------------
-- order_events
-- ---------------------------------------------------------------------------
create table public.order_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  event_type public.order_event_type not null,
  from_status public.order_status,
  to_status public.order_status,
  note text,
  actor_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index order_events_order_idx on public.order_events (order_id, created_at);

-- ---------------------------------------------------------------------------
-- invoices
-- ---------------------------------------------------------------------------
create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  amount_cents integer not null,
  status public.invoice_status not null default 'unpaid',
  method public.invoice_method,
  reference text,
  paid_at timestamptz,
  last_reminder_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index invoices_order_idx on public.invoices (order_id);
create index invoices_status_idx on public.invoices (status);

-- ---------------------------------------------------------------------------
-- payouts and payout_lines
-- ---------------------------------------------------------------------------
create table public.payouts (
  id uuid primary key default gen_random_uuid(),
  runner_id uuid not null references public.runners (id) on delete cascade,
  period_start date not null,
  period_end date not null,
  amount_cents integer not null default 0,
  status public.payout_status not null default 'pending',
  method public.payout_method,
  reference text,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index payouts_runner_period_idx on public.payouts (runner_id, period_start);

create table public.payout_lines (
  id uuid primary key default gen_random_uuid(),
  payout_id uuid not null references public.payouts (id) on delete cascade,
  order_id uuid not null references public.orders (id) on delete cascade,
  order_total_cents integer not null,
  runner_share_cents integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index payout_lines_order_idx on public.payout_lines (order_id);
create index payout_lines_payout_idx on public.payout_lines (payout_id);

-- ---------------------------------------------------------------------------
-- login_links: single-use sign-in links with per-role lifetimes
-- (15 minutes for Runners and admins, 30 minutes for Customers).
-- Only the SHA-256 hash of the token is stored.
-- ---------------------------------------------------------------------------
create table public.login_links (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  email text not null,
  purpose text not null check (purpose in ('runner', 'admin', 'customer')),
  redirect_to text not null default '/',
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index login_links_email_idx on public.login_links (lower(email));

-- ---------------------------------------------------------------------------
-- email_log: audit trail for every transactional email attempt
-- ---------------------------------------------------------------------------
create table public.email_log (
  id uuid primary key default gen_random_uuid(),
  to_email text not null,
  template text not null,
  subject text not null,
  status text not null check (status in ('sent', 'logged', 'failed')),
  provider_id text,
  error text,
  attempts integer not null default 1,
  related_order_id uuid references public.orders (id) on delete set null,
  related_runner_id uuid references public.runners (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index email_log_created_idx on public.email_log (created_at desc);

-- ---------------------------------------------------------------------------
-- updated_at triggers on every table
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'settings', 'profiles', 'customers', 'runners', 'runner_documents', 'runner_events',
    'orders', 'order_events', 'invoices', 'payouts', 'payout_lines', 'login_links', 'email_log'
  ]
  loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.set_updated_at()',
      t || '_set_updated_at', t
    );
  end loop;
end;
$$;

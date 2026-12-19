-- Launch waitlist (Robert, 2026-12-19).
-- Until enough Linen Concierges are approved with live payouts (settings.launch_runner_threshold), the booking
-- form takes no payment: people leave their name, email and ZIP on the waitlist instead. When enough are ready,
-- everyone on the list whose ZIP is served is emailed once. The same email is stored once (a second sign-up
-- updates the row). People outside the service area use the same list (source out_of_area).

alter table public.waitlist add column if not exists name text;
alter table public.waitlist add column if not exists source text not null default 'out_of_area';
alter table public.waitlist drop constraint if exists waitlist_source_check;
alter table public.waitlist add constraint waitlist_source_check check (source in ('out_of_area', 'not_open'));
alter table public.waitlist add column if not exists updated_at timestamptz not null default now();
-- When the "now open in your area" email went to this person (null: not yet). A new sign-up clears it.
alter table public.waitlist add column if not exists notified_at timestamptz;

-- One row per email, case-insensitive: keep the newest row of each email, then make it unique.
delete from public.waitlist w
  using public.waitlist newer
  where lower(w.email) = lower(newer.email)
    and (newer.created_at, newer.id) > (w.created_at, w.id);
drop index if exists public.waitlist_email_zip_idx;
create unique index if not exists waitlist_email_idx on public.waitlist (lower(email));

notify pgrst, 'reload schema';

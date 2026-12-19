-- Channel tracking (Robert, 2026-12-19, LAUNCH_PLAN.md section 13 B).
-- Robert advertises on several channels with links like porchpickuplaundry.com/?src=nextdoor. The tag is kept for
-- the visit and stored on waitlist sign-ups, Linen Concierge applications (runners) and orders, so the admin
-- Sources page can show which channels work. A visit with no tag is stored as 'direct'.
-- The column is called channel because waitlist.source (why they joined) and orders.source (which form booked it)
-- already exist and mean something else. The admin pages call it "Source".
-- Cleaned in the app (src/lib/channel.ts): lowercase letters, digits and hyphens, 30 characters at most.

alter table public.waitlist add column if not exists channel text not null default 'direct';
alter table public.runners add column if not exists channel text not null default 'direct';
alter table public.orders add column if not exists channel text not null default 'direct';

alter table public.waitlist drop constraint if exists waitlist_channel_check;
alter table public.waitlist add constraint waitlist_channel_check check (channel ~ '^[a-z0-9-]{1,30}$');
alter table public.runners drop constraint if exists runners_channel_check;
alter table public.runners add constraint runners_channel_check check (channel ~ '^[a-z0-9-]{1,30}$');
alter table public.orders drop constraint if exists orders_channel_check;
alter table public.orders add constraint orders_channel_check check (channel ~ '^[a-z0-9-]{1,30}$');

create index if not exists waitlist_channel_idx on public.waitlist (channel, created_at);
create index if not exists runners_channel_idx on public.runners (channel, created_at);
create index if not exists orders_channel_idx on public.orders (channel, created_at);

notify pgrst, 'reload schema';

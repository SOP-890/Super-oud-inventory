-- Run once in Supabase SQL Editor to enable adding Rack 11, 12, 13, ...
create table if not exists public.inventory_racks (
  rack_number integer primary key check (rack_number > 0),
  created_at timestamptz not null default now()
);

alter table public.inventory_racks enable row level security;

drop policy if exists "Public can view inventory racks" on public.inventory_racks;
create policy "Public can view inventory racks"
on public.inventory_racks for select using (true);

drop policy if exists "Approved admins manage inventory racks" on public.inventory_racks;
create policy "Approved admins manage inventory racks"
on public.inventory_racks for all to authenticated
using (exists (
  select 1 from public.inventory_admins a where a.user_id = auth.uid()
))
with check (exists (
  select 1 from public.inventory_admins a where a.user_id = auth.uid()
));

insert into public.inventory_racks (rack_number)
select generate_series(1,10)
on conflict (rack_number) do nothing;

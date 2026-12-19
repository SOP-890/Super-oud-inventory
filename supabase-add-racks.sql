-- Run once in Supabase SQL Editor.
-- Enables adding/removing racks and choosing 3 or 4 floors per rack.
create table if not exists public.inventory_racks (
  rack_number integer primary key check (rack_number > 0),
  floors_count integer not null default 4 check (floors_count in (3,4)),
  created_at timestamptz not null default now()
);

alter table public.inventory_racks
  add column if not exists floors_count integer not null default 4;

alter table public.inventory_racks
  drop constraint if exists inventory_racks_floors_count_check;

alter table public.inventory_racks
  add constraint inventory_racks_floors_count_check check (floors_count in (3,4));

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

insert into public.inventory_racks (rack_number, floors_count)
select generate_series(1,10), 4
on conflict (rack_number) do nothing;

-- SQL table privileges (RLS policies above still control which rows admins may change).
grant usage on schema public to anon, authenticated;
grant select on public.inventory_racks to anon, authenticated;
grant insert, update, delete on public.inventory_racks to authenticated;

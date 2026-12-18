-- Run once in Supabase SQL Editor to enable Add New Item with photos.
alter table public.inventory_products
  add column if not exists category text,
  add column if not exists image_url text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "Public can view product photos" on storage.objects;
create policy "Public can view product photos" on storage.objects
for select to anon, authenticated using (bucket_id = 'product-images');

drop policy if exists "Admins can upload product photos" on storage.objects;
create policy "Admins can upload product photos" on storage.objects
for insert to authenticated with check (
  bucket_id = 'product-images'
  and exists (select 1 from public.inventory_admins a where a.user_id = auth.uid())
);

drop policy if exists "Admins can update product photos" on storage.objects;
create policy "Admins can update product photos" on storage.objects
for update to authenticated using (
  bucket_id = 'product-images'
  and exists (select 1 from public.inventory_admins a where a.user_id = auth.uid())
) with check (
  bucket_id = 'product-images'
  and exists (select 1 from public.inventory_admins a where a.user_id = auth.uid())
);

drop policy if exists "Admins can delete product photos" on storage.objects;
create policy "Admins can delete product photos" on storage.objects
for delete to authenticated using (
  bucket_id = 'product-images'
  and exists (select 1 from public.inventory_admins a where a.user_id = auth.uid())
);


-- Shared expandable warehouse rack list (Rack 11, 12, 13, ...)
create table if not exists public.inventory_racks (
  rack_number integer primary key check (rack_number > 0),
  created_at timestamptz not null default now()
);
alter table public.inventory_racks enable row level security;
drop policy if exists "Public can view inventory racks" on public.inventory_racks;
create policy "Public can view inventory racks" on public.inventory_racks for select using (true);
drop policy if exists "Approved admins manage inventory racks" on public.inventory_racks;
create policy "Approved admins manage inventory racks" on public.inventory_racks for all to authenticated
using (exists (select 1 from public.inventory_admins a where a.user_id = auth.uid()))
with check (exists (select 1 from public.inventory_admins a where a.user_id = auth.uid()));
insert into public.inventory_racks (rack_number) select generate_series(1,10) on conflict (rack_number) do nothing;

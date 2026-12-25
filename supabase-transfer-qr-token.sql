-- Super Oud Inventory: compact QR receipt tokens for Zebra transfer labels.
-- Run this file once in Supabase SQL Editor after the transfer receipt management migration.

alter table public.inventory_products
  add column if not exists image_url text;

alter table public.inventory_branch_transfers
  add column if not exists qr_token uuid;

create index if not exists inventory_branch_transfers_qr_token_idx
  on public.inventory_branch_transfers(qr_token);

-- Admin-only: assign/refresh an unguessable token for all rows in one receipt.
create or replace function public.set_inventory_transfer_qr_token(
  p_receipt_no text,
  p_token uuid
) returns boolean
language plpgsql
security definer
set search_path=public
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.inventory_admins a where a.user_id=auth.uid()
  ) then
    raise exception 'Only approved inventory admins can create transfer QR tokens';
  end if;
  if p_receipt_no is null or trim(p_receipt_no)='' or p_token is null then
    raise exception 'Receipt number and QR token are required';
  end if;
  update public.inventory_branch_transfers
     set qr_token=p_token
   where receipt_no=p_receipt_no and status='COMPLETED';
  if not found then
    raise exception 'Active transfer receipt not found';
  end if;
  return true;
end;
$$;

-- Public scan endpoint: the random UUID is the only lookup key.
-- It returns only the requested receipt's item details, never a table listing.
create or replace function public.get_inventory_transfer_qr_details(p_token uuid)
returns jsonb
language sql
security definer
set search_path=public
as $$
  select jsonb_build_object(
    'receipt_no', max(t.receipt_no),
    'items', coalesce(
      jsonb_agg(
        jsonb_build_object(
          'code', t.product_code,
          'name', t.product_name,
          'quantity', t.quantity,
          'price', coalesce(p.price, ''),
          'image_url', coalesce(p.image_url, '')
        ) order by t.product_code
      ),
      '[]'::jsonb
    )
  )
  from public.inventory_branch_transfers t
  left join public.inventory_products p on p.code=t.product_code
  where t.qr_token=p_token
    and t.status='COMPLETED'
  having count(*) > 0;
$$;

revoke all on function public.set_inventory_transfer_qr_token(text,uuid) from public,anon;
grant execute on function public.set_inventory_transfer_qr_token(text,uuid) to authenticated;
revoke all on function public.get_inventory_transfer_qr_details(uuid) from public;
grant execute on function public.get_inventory_transfer_qr_details(uuid) to anon,authenticated;

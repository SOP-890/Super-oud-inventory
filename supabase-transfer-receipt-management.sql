-- Super Oud Inventory: grouped transfer receipts, edit and cancel support
alter table public.inventory_branch_transfers
 add column if not exists receipt_no text,
 add column if not exists shipper text,
 add column if not exists deliver_by text,
 add column if not exists status text not null default 'COMPLETED',
 add column if not exists cancelled_at timestamptz;

create index if not exists inventory_branch_transfers_receipt_no_idx
 on public.inventory_branch_transfers(receipt_no);
create index if not exists inventory_branch_transfers_created_at_idx
 on public.inventory_branch_transfers(created_at desc);

-- Give legacy rows an individual receipt number so every old record remains viewable.
update public.inventory_branch_transfers
 set receipt_no='BTR-LEGACY-'||lpad(id::text,8,'0')
 where receipt_no is null;

create or replace function public.create_inventory_transfer_receipt(
 p_from_branch text,p_to_branch text,p_items jsonb,p_note text default null,
 p_shipper text default null,p_deliver_by text default null
) returns text language plpgsql security definer set search_path=public as $$
declare v_receipt text; v_item jsonb; v_code text; v_qty integer; v_name text; v_stock integer;
begin
 if auth.uid() is null or not exists(select 1 from public.inventory_admins where user_id=auth.uid()) then raise exception 'Only approved inventory admins can transfer stock'; end if;
 if p_from_branch=p_to_branch then raise exception 'Source and destination branches must be different'; end if;
 if not exists(select 1 from public.inventory_branches where code=p_from_branch) or not exists(select 1 from public.inventory_branches where code=p_to_branch) then raise exception 'Branch not found'; end if;
 if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)<1 then raise exception 'Add at least one item'; end if;
 if exists(select 1 from jsonb_array_elements(p_items) x group by x->>'code' having count(*)>1) then raise exception 'Duplicate item codes are not allowed'; end if;
 v_receipt:='BTR-'||to_char(clock_timestamp(),'YYYYMMDD-HH24MISS-MS')||'-'||upper(substr(md5(random()::text),1,4));
 -- Lock and validate every product stock before changing any quantity.
 for v_item in select value from jsonb_array_elements(p_items) loop
  v_code:=v_item->>'code';v_qty:=(v_item->>'quantity')::integer;
  if v_qty is null or v_qty<1 then raise exception 'Invalid item quantity'; end if;
  select name into v_name from public.inventory_products where code=v_code;
  if v_name is null then raise exception 'Product not found: %',v_code; end if;
  insert into public.inventory_branch_stock(product_code,branch_code,stock) values(v_code,p_from_branch,0) on conflict do nothing;
  select stock into v_stock from public.inventory_branch_stock where product_code=v_code and branch_code=p_from_branch for update;
  if v_stock<v_qty then raise exception 'Insufficient stock for %; available %',v_code,v_stock; end if;
 end loop;
 for v_item in select value from jsonb_array_elements(p_items) loop
  v_code:=v_item->>'code';v_qty:=(v_item->>'quantity')::integer;
  select name into v_name from public.inventory_products where code=v_code;
  update public.inventory_branch_stock set stock=stock-v_qty,updated_at=now() where product_code=v_code and branch_code=p_from_branch;
  insert into public.inventory_branch_stock(product_code,branch_code,stock) values(v_code,p_to_branch,v_qty)
   on conflict(product_code,branch_code) do update set stock=inventory_branch_stock.stock+excluded.stock,updated_at=now();
  insert into public.inventory_branch_transfers(product_code,product_name,from_branch,to_branch,quantity,note,created_by,receipt_no,shipper,deliver_by,status)
   values(v_code,v_name,p_from_branch,p_to_branch,v_qty,nullif(trim(p_note),''),auth.uid(),v_receipt,nullif(trim(p_shipper),''),nullif(trim(p_deliver_by),''),'COMPLETED');
 end loop;
 return v_receipt;
end; $$;

create or replace function public.edit_inventory_transfer_receipt(
 p_receipt_no text,p_items jsonb,p_note text default null,p_shipper text default null,p_deliver_by text default null
) returns boolean language plpgsql security definer set search_path=public as $$
declare v_old record; v_item jsonb; v_code text; v_qty integer; v_name text; v_stock integer; v_from text; v_to text;
begin
 if auth.uid() is null or not exists(select 1 from public.inventory_admins where user_id=auth.uid()) then raise exception 'Only approved inventory admins can edit transfers'; end if;
 select from_branch,to_branch into v_from,v_to from public.inventory_branch_transfers where receipt_no=p_receipt_no and status='COMPLETED' limit 1 for update;
 if v_from is null then raise exception 'Active receipt not found'; end if;
 if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)<1 then raise exception 'Add at least one item'; end if;
 -- Restore old quantities first within this transaction.
 for v_old in select product_code,quantity from public.inventory_branch_transfers where receipt_no=p_receipt_no and status='COMPLETED' for update loop
  update public.inventory_branch_stock set stock=stock+v_old.quantity,updated_at=now() where product_code=v_old.product_code and branch_code=v_from;
  update public.inventory_branch_stock set stock=stock-v_old.quantity,updated_at=now() where product_code=v_old.product_code and branch_code=v_to and stock>=v_old.quantity;
  if not found then raise exception 'Cannot edit: destination branch no longer has enough stock for %',v_old.product_code; end if;
 end loop;
 delete from public.inventory_branch_transfers where receipt_no=p_receipt_no and status='COMPLETED';
 -- Validate and apply replacement items. Any error rolls back the whole function.
 if exists(select 1 from jsonb_array_elements(p_items) x group by x->>'code' having count(*)>1) then raise exception 'Duplicate item codes are not allowed'; end if;
 for v_item in select value from jsonb_array_elements(p_items) loop
  v_code:=v_item->>'code';v_qty:=(v_item->>'quantity')::integer;
  if v_qty is null or v_qty<1 then raise exception 'Invalid item quantity'; end if;
  select name into v_name from public.inventory_products where code=v_code;
  if v_name is null then raise exception 'Product not found: %',v_code; end if;
  insert into public.inventory_branch_stock(product_code,branch_code,stock) values(v_code,v_from,0) on conflict do nothing;
  select stock into v_stock from public.inventory_branch_stock where product_code=v_code and branch_code=v_from for update;
  if v_stock<v_qty then raise exception 'Insufficient stock for %; available %',v_code,v_stock; end if;
 end loop;
 for v_item in select value from jsonb_array_elements(p_items) loop
  v_code:=v_item->>'code';v_qty:=(v_item->>'quantity')::integer;
  select name into v_name from public.inventory_products where code=v_code;
  update public.inventory_branch_stock set stock=stock-v_qty,updated_at=now() where product_code=v_code and branch_code=v_from;
  insert into public.inventory_branch_stock(product_code,branch_code,stock) values(v_code,v_to,v_qty)
   on conflict(product_code,branch_code) do update set stock=inventory_branch_stock.stock+excluded.stock,updated_at=now();
  insert into public.inventory_branch_transfers(product_code,product_name,from_branch,to_branch,quantity,note,created_by,receipt_no,shipper,deliver_by,status)
   values(v_code,v_name,v_from,v_to,v_qty,nullif(trim(p_note),''),auth.uid(),p_receipt_no,nullif(trim(p_shipper),''),nullif(trim(p_deliver_by),''),'COMPLETED');
 end loop;
 return true;
end; $$;

create or replace function public.cancel_inventory_transfer_receipt(p_receipt_no text)
returns boolean language plpgsql security definer set search_path=public as $$
declare v_row record; v_from text; v_to text;
begin
 if auth.uid() is null or not exists(select 1 from public.inventory_admins where user_id=auth.uid()) then raise exception 'Only approved inventory admins can cancel transfers'; end if;
 select from_branch,to_branch into v_from,v_to from public.inventory_branch_transfers where receipt_no=p_receipt_no and status='COMPLETED' limit 1 for update;
 if v_from is null then raise exception 'Active receipt not found'; end if;
 for v_row in select product_code,quantity from public.inventory_branch_transfers where receipt_no=p_receipt_no and status='COMPLETED' for update loop
  update public.inventory_branch_stock set stock=stock+v_row.quantity,updated_at=now() where product_code=v_row.product_code and branch_code=v_from;
  update public.inventory_branch_stock set stock=stock-v_row.quantity,updated_at=now() where product_code=v_row.product_code and branch_code=v_to and stock>=v_row.quantity;
  if not found then raise exception 'Cannot cancel: destination branch no longer has enough stock for %',v_row.product_code; end if;
 end loop;
 update public.inventory_branch_transfers set status='CANCELLED',cancelled_at=now() where receipt_no=p_receipt_no and status='COMPLETED';
 return true;
end; $$;

revoke all on function public.create_inventory_transfer_receipt(text,text,jsonb,text,text,text) from public,anon;
revoke all on function public.edit_inventory_transfer_receipt(text,jsonb,text,text,text) from public,anon;
revoke all on function public.cancel_inventory_transfer_receipt(text) from public,anon;
grant execute on function public.create_inventory_transfer_receipt(text,text,jsonb,text,text,text) to authenticated;
grant execute on function public.edit_inventory_transfer_receipt(text,jsonb,text,text,text) to authenticated;
grant execute on function public.cancel_inventory_transfer_receipt(text) to authenticated;


-- Permanently delete a cancelled receipt only. Active transfers must be cancelled first.
create or replace function public.delete_cancelled_inventory_transfer_receipt(p_receipt_no text)
returns boolean language plpgsql security definer set search_path=public as $$
begin
 if auth.uid() is null or not exists(select 1 from public.inventory_admins where user_id=auth.uid()) then
  raise exception 'Only approved inventory admins can delete transfer receipts';
 end if;
 if not exists(select 1 from public.inventory_branch_transfers where receipt_no=p_receipt_no and status='CANCELLED') then
  raise exception 'Only cancelled receipts can be permanently deleted';
 end if;
 delete from public.inventory_branch_transfers where receipt_no=p_receipt_no and status='CANCELLED';
 return true;
end; $$;
revoke all on function public.delete_cancelled_inventory_transfer_receipt(text) from public,anon;
grant execute on function public.delete_cancelled_inventory_transfer_receipt(text) to authenticated;
